/**
 * In-memory cache service with namespaces, TTL and version invalidation.
 *
 * Caches never store secrets in plaintext; callers choose an app/realm/tenant-aware
 * namespace. Redis or another shared cache can implement the same facade later.
 */
import { Service } from 'cordis'
import type { Context } from 'cordis'

/** A cached value with an absolute expiry timestamp (0 means no expiry). */
export interface CacheEntry<T> {
  value: T
  expiresAt: number
}

/** Options for cache writes; `ttlMs=0` disables expiry. */
export interface CacheSetOptions {
  /** Time to live in milliseconds. `0` means no expiry. */
  ttlMs?: number
}

/**
 * Cache facade with namespaces and versioned invalidation. Keys always include
 * application/realm/tenant through the namespace chosen by callers; secrets
 * must never be cached in plaintext.
 */
export class CacheService extends Service {
  static provide = 'cache'
  private readonly stores = new Map<string, Map<string, CacheEntry<unknown>>>()
  private readonly versions = new Map<string, number>()
  private readonly maxEntries: number

  constructor(ctx: Context, options: { maxEntries?: number } = {}) {
    super(ctx, 'cache')
    this.maxEntries = options.maxEntries ?? 10_000
  }

  namespace(name: string): NamespacedCache {
    if (!/^[a-z0-9][a-z0-9_.:-]*$/i.test(name)) throw new Error(`Invalid cache namespace: ${name}`)
    return new NamespacedCache(this, name)
  }

  /** @internal */
  read<T>(namespace: string, key: string): T | undefined {
    const store = this.stores.get(this.versionedNamespace(namespace))
    const entry = store?.get(key)
    if (!entry) return undefined
    if (entry.expiresAt !== 0 && entry.expiresAt <= Date.now()) {
      store!.delete(key)
      return undefined
    }
    // Refresh LRU order.
    store!.delete(key)
    store!.set(key, entry)
    return entry.value as T
  }

  /** @internal */
  write<T>(namespace: string, key: string, value: T, options: CacheSetOptions = {}): void {
    const versioned = this.versionedNamespace(namespace)
    let store = this.stores.get(versioned)
    if (!store) {
      store = new Map()
      this.stores.set(versioned, store)
    }
    const ttl = options.ttlMs ?? 60_000
    if (ttl < 0) throw new Error('ttlMs must be >= 0')
    store.delete(key)
    store.set(key, { value, expiresAt: ttl === 0 ? 0 : Date.now() + ttl })
    this.evict(store)
  }

  /** @internal */
  remove(namespace: string, key: string): boolean {
    return this.stores.get(this.versionedNamespace(namespace))?.delete(key) ?? false
  }

  /** Invalidate all keys in a namespace without touching other versions. */
  invalidate(namespace: string): void {
    this.versions.set(namespace, (this.versions.get(namespace) ?? 0) + 1)
    // Old versions become unreachable; drop them to bound memory.
    for (const key of [...this.stores.keys()]) {
      if (key.startsWith(`${namespace}#`)) this.stores.delete(key)
    }
  }

  clear(): void {
    this.stores.clear()
    this.versions.clear()
  }

  get size(): number {
    let total = 0
    for (const store of this.stores.values()) total += store.size
    return total
  }

  /** Remove expired entries; called opportunistically by writes. */
  prune(now = Date.now()): number {
    let removed = 0
    for (const store of this.stores.values()) {
      for (const [key, entry] of store) {
        if (entry.expiresAt !== 0 && entry.expiresAt <= now) {
          store.delete(key)
          removed++
        }
      }
    }
    return removed
  }

  private evict(store: Map<string, CacheEntry<unknown>>): void {
    while (store.size > this.maxEntries) {
      const oldest = store.keys().next().value
      if (oldest === undefined) break
      store.delete(oldest)
    }
  }

  private versionedNamespace(namespace: string): string {
    return `${namespace}#${this.versions.get(namespace) ?? 0}`
  }
}

/** Thin per-namespace view, obtained through `cache.namespace(...)`. */
export class NamespacedCache {
  constructor(private readonly cache: CacheService, private readonly name: string) {}

  get<T>(key: string): T | undefined {
    return this.cache.read<T>(this.name, key)
  }

  set<T>(key: string, value: T, options?: CacheSetOptions): void {
    this.cache.write(this.name, key, value, options)
  }

  delete(key: string): boolean {
    return this.cache.remove(this.name, key)
  }

  async getOrSet<T>(key: string, factory: () => Promise<T> | T, options?: CacheSetOptions): Promise<T> {
    const cached = this.get<T>(key)
    if (cached !== undefined) return cached
    const value = await factory()
    this.set(key, value, options)
    return value
  }

  invalidate(): void {
    this.cache.invalidate(this.name)
  }
}
