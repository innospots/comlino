/**
 * Object storage port and local filesystem provider.
 *
 * Keys are framework-generated; user filenames never become paths. Writes are
 * atomic, reads reject symlinks/traversal, and Range/digest metadata are supported.
 */
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { lstat, mkdir, readdir, realpath, rename, rm, stat, unlink } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Readable } from 'node:stream'
import { Service } from 'cordis'
import type { Context } from 'cordis'

/** Object metadata including digest and size. */
export interface StorageObject {
  key: string
  size: number
  digest: string
  contentType?: string
  updatedAt: Date
}

/** A readable stream plus object metadata and optional range. */
export interface StorageReadResult {
  stream: Readable
  object: StorageObject
  range?: { start: number; end: number }
}

/** Object storage port implemented by local/S3 providers. */
export interface StorageProvider {
  put(source: Buffer | Readable | AsyncIterable<Uint8Array>, key: string, options?: { contentType?: string }): Promise<StorageObject>
  get(key: string, range?: { start: number; end: number }): Promise<StorageReadResult>
  delete(key: string): Promise<boolean>
  stat(key: string): Promise<StorageObject | undefined>
  list(prefix?: string): Promise<StorageObject[]>
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,511}$/

/** Validate an object key and reject traversal/absolute paths. */
export function assertSafeObjectKey(key: string): void {
  if (!KEY_PATTERN.test(key)) throw new Error('Invalid storage object key')
  if (key.includes('..') || key.startsWith('/') || key.includes('\\') || isAbsolute(key)) {
    throw new Error('Unsafe storage object key')
  }
  const segments = key.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error('Unsafe storage object key')
  }
}

/**
 * Local filesystem storage. Keys are framework-generated; user file names are
 * never used directly. Writes are atomic (temp + rename) and symlinks are
 * rejected when reading.
 */
export class LocalStorageProvider implements StorageProvider {
  constructor(private readonly root: string, private readonly options: { maxBytes?: number } = {}) {}

  private pathFor(key: string): string {
    assertSafeObjectKey(key)
    const target = resolve(this.root, key)
    const rel = relative(this.root, target)
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Unsafe storage object key')
    return target
  }

  /**
   * Reject symlinks in the existing part of a path. A key cannot escape the
   * root by placing a symlink in an intermediate directory and then writing
   * through it.
   */
  private async assertNoSymlinkAncestors(target: string): Promise<void> {
    const root = resolve(this.root)
    const parent = dirname(target)
    const segments = relative(root, parent).split(sep).filter(Boolean)
    let current = root
    for (const segment of ['.', ...segments]) {
      if (segment === '.') {
        try {
          const rootStat = await lstat(root)
          if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
            throw new Error('Storage root must be a real directory')
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
        }
        continue
      }
      current = join(current, segment)
      try {
        const info = await lstat(current)
        if (info.isSymbolicLink() || !info.isDirectory()) {
          throw new Error(`Unsafe storage path: ${current}`)
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') break
        throw error
      }
    }
  }

  private async assertRealParentInsideRoot(target: string): Promise<void> {
    const root = resolve(this.root)
    await mkdir(root, { recursive: true })
    const parent = dirname(target)
    await mkdir(parent, { recursive: true })
    const rootReal = await realpath(root)
    const parentReal = await realpath(parent)
    const rel = relative(rootReal, parentReal)
    if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('Unsafe storage path')
  }

  async put(
    source: Buffer | Readable | AsyncIterable<Uint8Array>,
    key: string,
    options: { contentType?: string } = {}
  ): Promise<StorageObject> {
    const target = this.pathFor(key)
    await this.assertNoSymlinkAncestors(target)
    await this.assertRealParentInsideRoot(target)
    const temp = `${target}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`
    const maxBytes = this.options.maxBytes ?? 512 * 1024 * 1024
    let size = 0
    const hash = createHash('sha256')
    const out = createWriteStream(temp, { flags: 'wx', mode: 0o600 })
    try {
      const input = Buffer.isBuffer(source) ? ReadableFromBuffer(source) : source
      for await (const chunk of input as AsyncIterable<Uint8Array>) {
        size += chunk.length
        if (size > maxBytes) throw new Error('Storage object exceeds size limit')
        hash.update(chunk)
        if (!out.write(chunk)) await new Promise<void>((res) => out.once('drain', () => res()))
      }
      await new Promise<void>((res, rej) => out.end((error?: Error | null) => (error ? rej(error) : res())))
      // Re-check immediately before the atomic rename: a parent directory could
      // have been replaced by a symlink while the stream was being written.
      await this.assertNoSymlinkAncestors(target)
      await this.assertRealParentInsideRoot(target)
      await rename(temp, target)
      const stats = await stat(target)
      return {
        key,
        size,
        digest: `sha256:${hash.digest('hex')}`,
        contentType: options.contentType,
        updatedAt: stats.mtime
      }
    } catch (error) {
      out.destroy()
      await rm(temp, { force: true }).catch(() => undefined)
      throw error
    }
  }

  async get(key: string, range?: { start: number; end: number }): Promise<StorageReadResult> {
    const target = this.pathFor(key)
    await this.assertNoSymlinkAncestors(target)
    const stats = await lstat(target)
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error('Storage object is not a regular file')
    const object: StorageObject = {
      key,
      size: stats.size,
      digest: await digestFile(target),
      updatedAt: stats.mtime
    }
    if (range) {
      if (stats.size === 0) throw new RangeError('Cannot read a range from an empty storage object')
      const start = Math.max(0, Math.min(range.start, stats.size - 1))
      const end = Math.max(start, Math.min(range.end, stats.size - 1))
      return { stream: createReadStream(target, { start, end }), object, range: { start, end } }
    }
    return { stream: createReadStream(target), object }
  }

  async delete(key: string): Promise<boolean> {
    const target = this.pathFor(key)
    await this.assertNoSymlinkAncestors(target)
    try {
      await unlink(target)
      return true
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  }

  async stat(key: string): Promise<StorageObject | undefined> {
    const target = this.pathFor(key)
    await this.assertNoSymlinkAncestors(target)
    try {
      const stats = await lstat(target)
      if (!stats.isFile() || stats.isSymbolicLink()) return undefined
      return {
        key,
        size: stats.size,
        digest: await digestFile(target),
        updatedAt: stats.mtime
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }
  }

  async list(prefix = ''): Promise<StorageObject[]> {
    const base = prefix ? this.pathFor(prefix) : this.root
    await this.assertNoSymlinkAncestors(base)
    if (prefix) {
      const info = await lstat(base).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return undefined
        throw error
      })
      if (!info) return []
      if (info.isSymbolicLink()) throw new Error('Storage list prefix must not be a symlink')
      if (!info.isDirectory()) return []
    }
    const result: StorageObject[] = []
    const walk = async (directory: string): Promise<void> => {
      let entries
      try {
        entries = await readdir(directory, { withFileTypes: true })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
        throw error
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue
        const full = resolve(directory, entry.name)
        if (entry.isDirectory()) await walk(full)
        else if (entry.isFile()) {
          const key = relative(this.root, full).split(sep).join('/')
          if (prefix && !key.startsWith(prefix)) continue
          const stats = await stat(full)
          result.push({
            key,
            size: stats.size,
            digest: await digestFile(full),
            updatedAt: stats.mtime
          })
        }
      }
    }
    await walk(base)
    return result.sort((a, b) => a.key.localeCompare(b.key))
  }
}

async function digestFile(path: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer)
  return `sha256:${hash.digest('hex')}`
}

function ReadableFromBuffer(buffer: Buffer): AsyncIterable<Uint8Array> {
  return (async function* () {
    yield buffer
  })()
}

/** Cordis service wrapper around a configurable storage provider. */
export class StorageService extends Service {
  static provide = 'storage'
  constructor(ctx: Context, readonly provider: StorageProvider) {
    super(ctx, 'storage')
  }
  put(source: Buffer | Readable | AsyncIterable<Uint8Array>, key: string, options?: { contentType?: string }): Promise<StorageObject> {
    return this.provider.put(source, key, options)
  }
  get(key: string, range?: { start: number; end: number }): Promise<StorageReadResult> {
    return this.provider.get(key, range)
  }
  delete(key: string): Promise<boolean> {
    return this.provider.delete(key)
  }
  stat(key: string): Promise<StorageObject | undefined> {
    return this.provider.stat(key)
  }
  list(prefix?: string): Promise<StorageObject[]> {
    return this.provider.list(prefix)
  }
}
