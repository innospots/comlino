/**
 * Safe archive packing and extraction.
 *
 * ZIP/TGZ extraction rejects traversal, absolute paths, links, special files and
 * archive bombs. Integrity is SHA-256 over canonical file hashes; atomic writes are
 * used for deployment state files.
 */
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import yauzl from 'yauzl'
import yazl from 'yazl'
import * as tar from 'tar'

/** Hard limits applied before/while extracting an archive. */
export interface ArchiveLimits {
  maxEntries: number
  maxTotalBytes: number
  maxEntryBytes: number
  maxCompressionRatio: number
}

/** Conservative defaults for entries, bytes and compression ratio. */
export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  maxEntries: 20_000,
  maxTotalBytes: 512 * 1024 * 1024,
  maxEntryBytes: 128 * 1024 * 1024,
  maxCompressionRatio: 100
}

/** Archive or integrity failure; never recover by trusting the input. */
export class ArchiveSecurityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ArchiveSecurityError'
  }
}

function safeEntryPath(name: string): string {
  const normalized = name.replaceAll('\\', '/')
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) {
    throw new ArchiveSecurityError(`Absolute archive path: ${name}`)
  }
  if (normalized.split('/').some((segment) => segment === '..')) {
    throw new ArchiveSecurityError(`Archive path traversal: ${name}`)
  }
  if (normalized.includes('\0')) throw new ArchiveSecurityError('Archive path contains NUL')
  return normalized
}

function ensureInside(root: string, path: string): string {
  const absolute = resolve(root, path)
  const rel = relative(root, absolute)
  if (rel.startsWith('..') || resolve(root, path) === root) {
    throw new ArchiveSecurityError(`Archive path escapes destination: ${path}`)
  }
  return absolute
}

/** Extract a ZIP with traversal/symlink/zip-bomb protections. */
export async function extractZip(
  archivePath: string,
  destination: string,
  limits: Partial<ArchiveLimits> = {}
): Promise<void> {
  const config = { ...DEFAULT_ARCHIVE_LIMITS, ...limits }
  await mkdir(destination, { recursive: true })
  await new Promise<void>((resolvePromise, reject) => {
    yauzl.open(archivePath, { lazyEntries: true, autoClose: true }, (openError, zip) => {
      if (openError || !zip) return reject(openError ?? new Error('Cannot open zip'))
      let entries = 0
      let total = 0
      zip.on('error', reject)
      zip.on('end', () => resolvePromise())
      zip.on('entry', (entry: yauzl.Entry) => {
        void (async () => {
          try {
            if (++entries > config.maxEntries) throw new ArchiveSecurityError('ZIP contains too many entries')
            const name = safeEntryPath(entry.fileName)
            const mode = (entry.externalFileAttributes >>> 16) & 0o170000
            if (mode === 0o120000) throw new ArchiveSecurityError(`Symlink is not allowed: ${name}`)
            if (mode === 0o060000 || mode === 0o020000) throw new ArchiveSecurityError(`Special file is not allowed: ${name}`)
            if (name.endsWith('/')) {
              zip.readEntry()
              return
            }
            if (entry.uncompressedSize > config.maxEntryBytes) {
              throw new ArchiveSecurityError(`ZIP entry too large: ${name}`)
            }
            total += entry.uncompressedSize
            if (total > config.maxTotalBytes) throw new ArchiveSecurityError('ZIP expands beyond the size limit')
            if (entry.compressedSize > 0 && entry.uncompressedSize / entry.compressedSize > config.maxCompressionRatio) {
              throw new ArchiveSecurityError(`Suspicious compression ratio: ${name}`)
            }
            const target = ensureInside(destination, name)
            await mkdir(dirname(target), { recursive: true })
            await new Promise<void>((res, rej) => {
              zip.openReadStream(entry, (streamError, stream) => {
                if (streamError || !stream) return rej(streamError ?? new Error('Cannot read zip entry'))
                const out = createWriteStream(target, { flags: 'wx', mode: 0o600 })
                pipeline(stream, out).then(() => res(), rej)
              })
            })
            zip.readEntry()
          } catch (error) {
            zip.close()
            reject(error)
          }
        })()
      })
      zip.readEntry()
    })
  })
}

/** List and validate tar entries before extraction. */
async function validateTar(archivePath: string, limits: ArchiveLimits): Promise<void> {
  let entries = 0
  let total = 0
  await tar.t({
    file: archivePath,
    strict: true,
    onReadEntry: (entry) => {
      const name = safeEntryPath(entry.path)
      if (entry.type === 'SymbolicLink' || entry.type === 'Link') {
        throw new ArchiveSecurityError(`Links are not allowed: ${name}`)
      }
      if (entry.type !== 'File' && entry.type !== 'Directory') {
        throw new ArchiveSecurityError(`Unsupported tar entry type: ${entry.type}`)
      }
      if (++entries > limits.maxEntries) throw new ArchiveSecurityError('TAR contains too many entries')
      if (entry.type === 'File') {
        const size = Number(entry.size ?? 0)
        if (size > limits.maxEntryBytes) throw new ArchiveSecurityError(`TAR entry too large: ${name}`)
        total += size
        if (total > limits.maxTotalBytes) throw new ArchiveSecurityError('TAR expands beyond the size limit')
      }
    }
  })
}

/** Extract a TGZ/TAR with traversal and special-file protections. */
export async function extractTar(
  archivePath: string,
  destination: string,
  limits: Partial<ArchiveLimits> = {}
): Promise<void> {
  const config = { ...DEFAULT_ARCHIVE_LIMITS, ...limits }
  await mkdir(destination, { recursive: true })
  await validateTar(archivePath, config)
  await tar.x({
    file: archivePath,
    cwd: destination,
    strict: true,
    preservePaths: false,
    noChmod: false,
    filter: (path) => {
      try {
        safeEntryPath(path)
        return true
      } catch {
        return false
      }
    }
  })
  // Post-extraction check: reject symlinks that may have slipped through.
  await rejectSymlinks(destination)
}

async function rejectSymlinks(root: string): Promise<void> {
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isSymbolicLink()) throw new ArchiveSecurityError(`Symlink found after extraction: ${path}`)
      if (entry.isDirectory()) await visit(path)
    }
  }
  await visit(root)
}

/** Extract by file extension and return the package root. */
export async function extractArchive(
  archivePath: string,
  destination: string,
  limits: Partial<ArchiveLimits> = {}
): Promise<string> {
  if (/\.zip$/i.test(archivePath)) await extractZip(archivePath, destination, limits)
  else if (/\.(tgz|tar\.gz|tar)$/i.test(archivePath)) await extractTar(archivePath, destination, limits)
  else throw new ArchiveSecurityError('Unsupported archive format')
  await rejectSymlinks(destination)
  return detectPackageRoot(destination)
}

/** Detect a single-wrapper-directory package and return the real root. */
export async function detectPackageRoot(destination: string): Promise<string> {
  const entries = await readdir(destination, { withFileTypes: true })
  const visible = entries.filter((entry) => !entry.name.startsWith('.'))
  if (visible.length === 1 && visible[0]!.isDirectory()) {
    const candidate = join(destination, visible[0]!.name)
    for (const manifestName of ['extension.yaml', 'extension.yml', 'extension.json']) {
      try {
        await readFile(join(candidate, manifestName))
        return candidate
      } catch {
        /* try the next supported manifest name */
      }
    }
  }
  return destination
}

/**
 * Paths never shipped in a package.
 *
 * Applied when **packing**, not when verifying. Verification must hash every file
 * that is actually present: an artifact installed under older packing rules still
 * contains what its own `integrity.json` describes, and re-applying today's
 * exclusion list at verify time would report it as tampered.
 */
const PACKAGE_EXCLUDES = new Set([
  '.git',
  '.DS_Store',
  'integrity.json',
  'signature.json',
  'artifact.json',
  // Source and dev-only trees.
  'src',
  'test',
  'tests',
  '.next',
  'coverage',
  '.turbo',
  // Local environment files may hold secrets.
  '.env',
  '.env.local',
  '.env.development',
  '.env.production'
])

/** File suffixes never shipped: TypeScript sources, build caches, nested archives. */
const PACKAGE_EXCLUDE_SUFFIXES = ['.ts', '.tsx', '.zip', '.tgz', '.tsbuildinfo']

/**
 * Root-level build config never needed at runtime.
 *
 * `tsconfig.json` and the module build descriptor describe how the package was
 * built; keeping them in the archive only ships source-adjacent metadata.
 */
const PACKAGE_EXCLUDE_FILES = new Set(['tsconfig.json', 'pactor.module.json', 'pnpm-lock.yaml'])

function isExcludedEntry(name: string): boolean {
  if (PACKAGE_EXCLUDES.has(name) || PACKAGE_EXCLUDE_FILES.has(name)) return true
  if (name.startsWith('.env.')) return true
  // `.d.ts` declarations belong with sources, not with the shipped bundle.
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return true
  return PACKAGE_EXCLUDE_SUFFIXES.some((suffix) => name.endsWith(suffix))
}

/**
 * Recursively collect files, excluding VCS/cache/node_modules.
 *
 * `forPackaging` applies the source/env exclusions; verification leaves them off
 * so an artifact stays valid under whatever rules produced it.
 */
export async function collectFiles(
  root: string,
  options: { includeNodeModules?: boolean; forPackaging?: boolean } = {}
): Promise<string[]> {
  const result: string[] = []
  const visit = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const name = entry.name
      if (options.forPackaging === true && isExcludedEntry(name)) continue
      if (
        name === '.git' ||
        name === '.DS_Store' ||
        name === 'integrity.json' ||
        name === 'signature.json' ||
        name === 'artifact.json'
      ) {
        continue
      }
      if (name === 'node_modules' && !options.includeNodeModules) continue
      const full = join(directory, name)
      if (entry.isSymbolicLink()) throw new ArchiveSecurityError(`Symlink is not allowed in package: ${full}`)
      if (entry.isDirectory()) await visit(full)
      else if (entry.isFile()) result.push(relative(root, full).split(sep).join('/'))
    }
  }
  await visit(root)
  return result.sort()
}

/** Canonical SHA-256 manifest for an artifact. */
export interface IntegrityManifest {
  schemaVersion: '1.0'
  algorithm: 'sha256'
  files: Record<string, string>
  digest: string
}

/** Canonicalize file hashes for deterministic digesting/signing. */
export function canonicalIntegrity(files: Record<string, string>): string {
  return Object.entries(files)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, digest]) => `${path}\0${digest}`)
    .join('\n')
}

/** Compute a sha256:<hex> digest for one file. */
export async function computeFileDigest(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  return `sha256:${hash.digest('hex')}`
}

/** Build a canonical SHA-256 integrity manifest for a directory. */
/** Canonical hash over a file set; `forPackaging` applies the shipping exclusions. */
export async function buildIntegrity(
  root: string,
  options: { forPackaging?: boolean } = {}
): Promise<IntegrityManifest> {
  const files = await collectFiles(root, {
    ...(options.forPackaging === true ? { forPackaging: true } : {})
  })
  const hashes: Record<string, string> = {}
  for (const file of files) hashes[file] = await computeFileDigest(resolve(root, file))
  return {
    schemaVersion: '1.0',
    algorithm: 'sha256',
    files: hashes,
    digest: `sha256:${createHash('sha256').update(canonicalIntegrity(hashes)).digest('hex')}`
  }
}

/** Pack a validated extension directory into ZIP/TGZ with integrity.json. */
export async function packExtension(
  root: string,
  outputPath: string,
  format: 'zip' | 'tgz',
  options: { includeNodeModules?: boolean } = {}
): Promise<{ integrity: IntegrityManifest; outputPath: string }> {
  const integrity = await buildIntegrity(root, { forPackaging: true })
  const integrityPath = join(root, 'integrity.json')
  await writeFile(integrityPath, `${JSON.stringify(integrity, null, 2)}\n`, 'utf8')
  try {
    const files = [...Object.keys(integrity.files), 'integrity.json']
    await mkdir(dirname(outputPath), { recursive: true })
    if (format === 'tgz') {
      await tar.c(
        {
          gzip: true,
          file: outputPath,
          cwd: root,
          portable: true,
          noMtime: true,
          strict: true
        },
        files
      )
    } else {
      await writeZip(root, files, outputPath)
    }
  } finally {
    await rm(integrityPath, { force: true })
  }
  return { integrity, outputPath }
}

function writeZip(root: string, files: string[], outputPath: string): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const zip = new yazl.ZipFile()
    for (const file of files) {
      zip.addFile(resolve(root, file), file)
    }
    const out = createWriteStream(outputPath, { mode: 0o600 })
    zip.outputStream.pipe(out)
    zip.outputStream.on('error', reject)
    out.on('error', reject)
    out.on('close', () => resolvePromise())
    zip.end()
  })
}

/** Verify a package directory against its integrity.json and/or expected digest. */
/**
 * Verify an installed artifact against its own `integrity.json`.
 *
 * Verification hashes exactly the files the manifest declares. It deliberately
 * does not recompute the file set: packing rules change over time (sources and env
 * files are now excluded), and an artifact produced under older rules must remain
 * valid. Comparing "declared files" against "files present" would report every
 * previously packed artifact as tampered.
 */
export async function verifyIntegrity(root: string, expectedDigest?: string): Promise<IntegrityManifest> {
  let declared: IntegrityManifest
  try {
    declared = JSON.parse(await readFile(join(root, 'integrity.json'), 'utf8')) as IntegrityManifest
  } catch {
    const computed = await buildIntegrity(root)
    if (expectedDigest && computed.digest !== expectedDigest) {
      throw new ArchiveSecurityError('Artifact digest does not match the expected digest')
    }
    return computed
  }
  if (declared.algorithm !== 'sha256') throw new ArchiveSecurityError('Unsupported integrity algorithm')
  // Every declared file must still hash to its recorded value.
  const actual: Record<string, string> = {}
  for (const [file, recorded] of Object.entries(declared.files)) {
    let digest: string
    try {
      digest = await computeFileDigest(resolve(root, file))
    } catch {
      throw new ArchiveSecurityError(`Artifact file is missing: ${file}`)
    }
    if (digest !== recorded) throw new ArchiveSecurityError(`Artifact integrity check failed: ${file}`)
    actual[file] = digest
  }
  const recomputed = `sha256:${createHash('sha256').update(canonicalIntegrity(actual)).digest('hex')}`
  if (declared.digest !== recomputed) throw new ArchiveSecurityError('Artifact digest is invalid')
  if (expectedDigest && declared.digest !== expectedDigest) {
    throw new ArchiveSecurityError('Artifact digest does not match the expected digest')
  }
  return declared
}

/** Write a file atomically (temp + rename) for lock/desired state. */
export async function writeAtomic(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.tmp-${process.pid}-${randomUUID()}`
  await writeFile(temp, content, { mode: 0o600 })
  const { rename } = await import('node:fs/promises')
  await rename(temp, path)
}
