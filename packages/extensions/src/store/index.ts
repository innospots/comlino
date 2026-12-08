/**
 * Immutable artifact store.
 *
 * Artifacts live at extensions/<id>/<version>/<sha256>/ and are committed by an
 * atomic rename from staging. SHA-256 integrity is mandatory; Ed25519 signatures
 * are optional and must verify against an externally configured trust root.
 */
import { createHash, sign, verify } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { loadManifest, type ExtensionManifest } from '../manifest/index.js'
import {
  ArchiveSecurityError,
  buildIntegrity,
  canonicalIntegrity,
  collectFiles,
  detectPackageRoot,
  verifyIntegrity,
  writeAtomic,
  type IntegrityManifest
} from '../source/archive.js'

/** Ed25519 signature over the canonical integrity file list. */
export interface ArtifactSignature {
  algorithm: 'ed25519'
  keyId: string
  /** base64 signature over canonicalIntegrity(files). */
  signature: string
}

/** Original acquisition source retained for lock/audit provenance. */
export interface ArtifactSource {
  type: 'local' | 'git' | 'npm' | 'zip' | 'tgz'
  uri: string
  commit?: string
  integrity?: string
}

/** Immutable installed artifact metadata and manifest. */
export interface InstalledArtifact {
  id: string
  version: string
  /** sha256:<hex> over canonical integrity files. */
  digest: string
  /** Absolute immutable artifact directory. */
  path: string
  manifest: ExtensionManifest
  integrity: IntegrityManifest
  installedAt: Date
  /** Acquisition provenance; absent on older artifacts. */
  source?: ArtifactSource
}

const ARTIFACT_ID = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/
const ARTIFACT_VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
const ARTIFACT_DIGEST = /^sha256:[0-9a-f]{64}$/

function assertArtifactCoordinate(id: string, version: string, digest?: string): void {
  if (!ARTIFACT_ID.test(id)) throw new ArchiveSecurityError(`Invalid artifact id: ${id}`)
  if (!ARTIFACT_VERSION.test(version)) throw new ArchiveSecurityError(`Invalid artifact version: ${version}`)
  if (digest !== undefined && !ARTIFACT_DIGEST.test(digest)) {
    throw new ArchiveSecurityError(`Invalid artifact digest: ${digest}`)
  }
}

function assertArtifactSource(source: ArtifactSource | undefined): void {
  if (!source) return
  if (!['local', 'git', 'npm', 'zip', 'tgz'].includes(source.type)) {
    throw new ArchiveSecurityError(`Invalid artifact source type: ${source.type}`)
  }
  if (!source.uri || source.uri.includes('\0')) throw new ArchiveSecurityError('Artifact source URI is required')
  if (source.type === 'git' && !/^[0-9a-f]{40,64}$/.test(source.commit ?? '')) {
    throw new ArchiveSecurityError('Git artifacts require an immutable commit')
  }
}

/** Digest the canonical file-hash map as sha256:<hex>. */
export function integrityDigest(files: Record<string, string>): string {
  return `sha256:${createHash('sha256').update(canonicalIntegrity(files)).digest('hex')}`
}

/** Sign the canonical integrity manifest with an Ed25519 private key. */
export function signIntegrity(integrity: IntegrityManifest, privateKeyPem: string, keyId = 'default'): ArtifactSignature {
  const signature = sign(null, Buffer.from(canonicalIntegrity(integrity.files)), privateKeyPem).toString('base64')
  return { algorithm: 'ed25519', keyId, signature }
}

/** Verify an artifact signature against an externally configured trust root. */
export function verifyArtifactSignature(
  integrity: IntegrityManifest,
  signature: ArtifactSignature,
  publicKeyPem: string
): boolean {
  if (signature.algorithm !== 'ed25519') return false
  try {
    return verify(
      null,
      Buffer.from(canonicalIntegrity(integrity.files)),
      publicKeyPem,
      Buffer.from(signature.signature, 'base64')
    )
  } catch {
    return false
  }
}

/** Signature trust policy for an artifact store. */
export interface ArtifactStoreOptions {
  /** Trusted public keys by keyId; empty means unsigned packages are rejected in production. */
  trustRoots?: Record<string, string>
  /** Allow unsigned development artifacts. */
  allowUnsigned?: boolean
}

/**
 * Immutable artifact store:
 *   extensions/<id>/<version>/<sha256>/
 * Staging lives on the same filesystem and is atomically renamed on commit.
 */
export class ArtifactStore {
  constructor(
    private readonly root: string,
    private readonly options: ArtifactStoreOptions = {}
  ) {}

  /** Absolute artifact-store root. */
  get rootPath(): string {
    return this.root
  }

  /** Create a unique staging directory on the store filesystem. */
  async stage(): Promise<string> {
    const staging = resolve(this.root, '.staging', randomUUID())
    await mkdir(staging, { recursive: true })
    return staging
  }

  /** Copy a local/extension source into staging (no symlinks). */
  async stageDirectory(source: string): Promise<string> {
    const staging = await this.stage()
    await copyTree(source, staging)
    return staging
  }

  /** Commit a validated staging tree into the immutable store. */
  async commit(
    staging: string,
    manifest: ExtensionManifest,
    options: {
      expectedDigest?: string
      signature?: ArtifactSignature
      integrity?: IntegrityManifest
      source?: ArtifactSource
    } = {}
  ): Promise<InstalledArtifact> {
    assertArtifactCoordinate(manifest.id, manifest.version)
    assertArtifactSource(options.source)
    const detected = await detectPackageRoot(staging)
    const integrity = options.integrity ?? (await verifyIntegrity(detected))
    const digest = integrity.digest
    if (options.expectedDigest && digest !== options.expectedDigest) {
      throw new ArchiveSecurityError('Artifact digest does not match the expected digest')
    }
    if (options.signature) {
      const key = this.options.trustRoots?.[options.signature.keyId]
      if (!key) throw new ArchiveSecurityError(`Unknown signature key: ${options.signature.keyId}`)
      if (!verifyArtifactSignature(integrity, options.signature, key)) {
        throw new ArchiveSecurityError('Artifact signature verification failed')
      }
    } else if (!this.options.allowUnsigned) {
      throw new ArchiveSecurityError('Unsigned artifacts are not allowed by the deployment policy')
    }
    const digestHex = digest.replace(/^sha256:/, '')
    const final = resolve(this.root, manifest.id, manifest.version, digestHex)
    try {
      const existing = await stat(final)
      if (existing.isDirectory()) {
        await rm(staging, { recursive: true, force: true })
        const artifact = await this.read(manifest.id, manifest.version, digest)
        if (!artifact) throw new ArchiveSecurityError(`Committed artifact is unreadable: ${manifest.id}@${manifest.version}`)
        return artifact
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    await mkdir(resolve(this.root, manifest.id, manifest.version), { recursive: true })
    // Persist the integrity file inside the final artifact before the rename.
    await writeAtomic(join(detected, 'integrity.json'), `${JSON.stringify(integrity, null, 2)}\n`)
    await rename(detected, final)
    if (detected !== staging) await rm(staging, { recursive: true, force: true }).catch(() => undefined)
    const artifact: InstalledArtifact = {
      id: manifest.id,
      version: manifest.version,
      digest,
      path: final,
      manifest,
      integrity,
      installedAt: new Date(),
      source: options.source
    }
    await writeAtomic(join(final, 'artifact.json'), `${JSON.stringify({
      id: artifact.id,
      version: artifact.version,
      digest: artifact.digest,
      installedAt: artifact.installedAt.toISOString(),
      ...(artifact.source ? { source: artifact.source } : {})
    }, null, 2)}\n`)
    return artifact
  }

  /**
   * Read and integrity-check one installed artifact.
   *
   * The store keeps every installed digest under `<id>/<version>/<digest>/`, so
   * one version can hold several artifacts: repacking with the same version
   * produces a new digest and leaves the old one on disk. Directory order is
   * filesystem-dependent, so selecting "the first directory" would make which
   * bytes run nondeterministic. Without an explicit digest, pick the most
   * recently installed artifact instead.
   */
  async read(id: string, version: string, digest?: string): Promise<InstalledArtifact | undefined> {
    assertArtifactCoordinate(id, version, digest)
    const versionDir = resolve(this.root, id, version)
    let dirs: string[]
    try {
      dirs = await readdir(versionDir)
    } catch {
      return undefined
    }
    const candidates = digest ? [digest.replace(/^sha256:/, '')] : dirs
    const matches: InstalledArtifact[] = []
    for (const candidate of candidates) {
      const path = join(versionDir, candidate)
      if (!existsSync(path)) continue
      const { manifest } = await loadManifest(path)
      const integrity = await verifyIntegrity(path)
      const info = await readFile(join(path, 'artifact.json'), 'utf8').catch(() => undefined)
      const metadata = info ? (JSON.parse(info) as { installedAt?: string; source?: ArtifactSource }) : {}
      assertArtifactSource(metadata.source)
      matches.push({
        id,
        version,
        digest: integrity.digest,
        path,
        manifest,
        integrity,
        installedAt: metadata.installedAt ? new Date(metadata.installedAt) : new Date(0),
        source: metadata.source
      })
      // An explicit digest addresses exactly one artifact.
      if (digest) break
    }
    if (matches.length === 0) return undefined
    // Most recently installed wins; ties broken by digest for determinism.
    return matches.sort(
      (a, b) => b.installedAt.getTime() - a.installedAt.getTime() || b.digest.localeCompare(a.digest)
    )[0]
  }

  /**
   * List all artifacts, optionally filtered by extension id. `strict: false`
   * skips unreadable/tampered artifacts for diagnostics; deployment paths should
   * keep the default fail-closed behavior.
   */
  async list(id?: string, options: { strict?: boolean } = {}): Promise<InstalledArtifact[]> {
    const result: InstalledArtifact[] = []
    let ids: string[]
    try {
      ids = await readdir(this.root)
    } catch {
      return result
    }
    for (const extensionId of ids.filter((entry) => entry !== '.staging')) {
      if (id && extensionId !== id) continue
      let versions: string[]
      try {
        versions = await readdir(join(this.root, extensionId))
      } catch {
        continue
      }
      for (const version of versions) {
        try {
          const artifact = await this.read(extensionId, version)
          if (artifact) result.push(artifact)
        } catch (error) {
          if (options.strict !== false) throw error
        }
      }
    }
    return result.sort((a, b) => a.id.localeCompare(b.id) || a.version.localeCompare(b.version))
  }

  /** Find one installed artifact by id/version/digest. */
  async find(id: string, version: string, digest?: string): Promise<InstalledArtifact | undefined> {
    return this.read(id, version, digest)
  }

  /** Remove an artifact directory; never touches business data. */
  async remove(id: string, version: string, digest: string): Promise<boolean> {
    assertArtifactCoordinate(id, version, digest)
    const path = resolve(this.root, id, version, digest.replace(/^sha256:/, ''))
    try {
      await rm(path, { recursive: true, force: true })
      return true
    } catch {
      return false
    }
  }

  /** Recompute and verify artifact integrity. */
  async verify(path: string, expectedDigest?: string): Promise<IntegrityManifest> {
    return verifyIntegrity(path, expectedDigest)
  }

  /** List package files contributing to integrity. */
  async listFiles(path: string): Promise<string[]> {
    return collectFiles(path)
  }
}

async function copyTree(source: string, destination: string): Promise<void> {
  const entries = await readdir(source, { withFileTypes: true })
  await mkdir(destination, { recursive: true })
  for (const entry of entries) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isSymbolicLink()) throw new ArchiveSecurityError(`Symlink is not allowed: ${from}`)
    if (entry.isDirectory()) await copyTree(from, to)
    else if (entry.isFile()) await cp(from, to)
  }
}

export { buildIntegrity }
