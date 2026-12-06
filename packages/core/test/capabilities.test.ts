import { Context } from 'cordis'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CacheService } from '@comlino/core/cache'
import { Executor } from '@comlino/core'
import { CordisEventBus } from '@comlino/core/events'
import { LocalStorageProvider, assertSafeObjectKey } from '@comlino/core/storage'
import { SchedulerService } from '@comlino/core/scheduler'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('cache', () => {
  it('namespaces, expires and versions entries', async () => {
    const cache = new CacheService(new Context(), { maxEntries: 2 })
    const tenant = cache.namespace('crm:tenant:t1')
    tenant.set('a', 1, { ttlMs: 10 })
    expect(tenant.get('a')).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(tenant.get('a')).toBeUndefined()
    tenant.set('b', 2, { ttlMs: 0 })
    expect(await tenant.getOrSet('b', () => 3)).toBe(2)
    tenant.invalidate()
    expect(tenant.get('b')).toBeUndefined()
  })

  it('evicts oldest entries at capacity', () => {
    const cache = new CacheService(new Context(), { maxEntries: 2 })
    const ns = cache.namespace('x')
    ns.set('a', 1)
    ns.set('b', 2)
    ns.set('c', 3)
    expect(ns.get('a')).toBeUndefined()
    expect(ns.get('c')).toBe(3)
  })
})

describe('local storage', () => {
  it('writes, reads, ranges, stats and deletes objects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-storage-'))
    dirs.push(root)
    const storage = new LocalStorageProvider(root)
    const object = await storage.put(Buffer.from('hello world'), 'tenant/t1/file.txt', { contentType: 'text/plain' })
    expect(object.size).toBe(11)
    expect(object.digest).toMatch(/^sha256:/)
    const read = await storage.get('tenant/t1/file.txt')
    const chunks: Buffer[] = []
    for await (const chunk of read.stream) chunks.push(chunk as Buffer)
    expect(Buffer.concat(chunks).toString()).toBe('hello world')
    const range = await storage.get('tenant/t1/file.txt', { start: 0, end: 4 })
    const rangeChunks: Buffer[] = []
    for await (const chunk of range.stream) rangeChunks.push(chunk as Buffer)
    expect(Buffer.concat(rangeChunks).toString()).toBe('hello')
    expect((await storage.stat('tenant/t1/file.txt'))?.size).toBe(11)
    expect(await storage.delete('tenant/t1/file.txt')).toBe(true)
    expect(await storage.delete('tenant/t1/file.txt')).toBe(false)
  })

  it('rejects path traversal and absolute keys', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-storage-'))
    dirs.push(root)
    const storage = new LocalStorageProvider(root)
    expect(() => assertSafeObjectKey('../etc/passwd')).toThrow()
    expect(() => assertSafeObjectKey('/etc/passwd')).toThrow()
    await expect(storage.put(Buffer.from('x'), '../escape')).rejects.toThrow()
    expect(() => assertSafeObjectKey('a//b')).toThrow()
  })

  it('rejects ranges on empty objects and writes through symlinked directories', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-storage-'))
    const outside = await mkdtemp(join(tmpdir(), 'comlino-storage-outside-'))
    dirs.push(root, outside)
    await symlink(outside, join(root, 'linked'))
    const storage = new LocalStorageProvider(root)
    await storage.put(Buffer.alloc(0), 'empty.bin')
    await expect(storage.get('empty.bin', { start: 0, end: 1 })).rejects.toThrow(/empty/)
    await expect(storage.put(Buffer.from('x'), 'linked/escape.txt')).rejects.toThrow(/Unsafe/)
  })
})

describe('scheduler', () => {
  it('runs, single-flights and cancels jobs', async () => {
    let runs = 0
    const scheduler = new SchedulerService(new Context())
    scheduler.schedule({
      id: 'tick',
      everyMs: 10,
      actor: { id: 'system', kind: 'system' },
      scope: { type: 'system' },
      handler: () => {
        runs++
      }
    })
    expect(scheduler.size).toBe(1)
    await new Promise((resolve) => setTimeout(resolve, 55))
    expect(runs).toBeGreaterThan(0)
    scheduler.cancel('tick')
    const stopped = runs
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(runs).toBe(stopped)
    await scheduler.stop()
  })

  it('passes explicit actor/scope and waits for handlers during stop', async () => {
    let seen: { actorId: string; scopeType: string } | undefined
    let finished = false
    const scheduler = new SchedulerService(new Context())
    scheduler.schedule({
      id: 'context',
      everyMs: 1000,
      runOnStart: true,
      actor: { id: 'system', kind: 'system' },
      scope: { type: 'system' },
      handler: async (context) => {
        seen = { actorId: context.actor.id, scopeType: context.scope.type }
        await new Promise((resolve) => setTimeout(resolve, 25))
        finished = true
      }
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(seen).toEqual({ actorId: 'system', scopeType: 'system' })
    await scheduler.stop()
    expect(finished).toBe(true)
  })

  it('rejects duplicate ids and invalid definitions', () => {
    const scheduler = new SchedulerService(new Context())
    const definition = {
      id: 'x',
      everyMs: 1000,
      actor: { id: 'system', kind: 'system' as const },
      scope: { type: 'system' as const },
      handler: () => undefined
    }
    scheduler.schedule(definition)
    expect(() => scheduler.schedule(definition)).toThrow(/Duplicate/)
    expect(() => scheduler.schedule({ ...definition, id: 'y', everyMs: undefined })).toThrow(/Exactly one/)
    void scheduler.stop()
  })
})

describe('domain events', () => {
  it('surfaces handler failures to the publisher', async () => {
    const bus = new CordisEventBus()
    bus.subscribe('example.event', () => {
      throw new Error('handler failed')
    })
    await expect(
      bus.publish({
        id: 'event-1',
        type: 'example.event',
        version: 1,
        occurredAt: new Date(),
        applicationId: 'app',
        scope: { type: 'system' },
        actor: { id: 'u1', kind: 'user' },
        correlationId: 'corr-1',
        payload: {}
      })
    ).rejects.toThrow('handler failed')
    await bus.drain()
    bus.clear()
  })
})

describe('executor', () => {
  it('bounds concurrency and reports progress', async () => {
    let active = 0
    let peak = 0
    const progress: number[] = []
    const executor = new Executor({ concurrency: 2, onProgress: (p) => progress.push(p.completed) })
    const result = await executor.run([1, 2, 3, 4, 5], async (value) => {
      active++
      peak = Math.max(peak, active)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active--
      return value * 2
    })
    expect(result.succeeded).toBe(5)
    expect(peak).toBeLessThanOrEqual(2)
    expect(progress.at(-1)).toBe(5)
    expect(result.results.map((entry) => entry.value)).toEqual([2, 4, 6, 8, 10])
  })

  it('retries idempotent work and supports cancellation', async () => {
    let attempts = 0
    const executor = new Executor({ retries: 1, retryDelayMs: 1 })
    const result = await executor.run(['a'], async () => {
      attempts++
      if (attempts === 1) throw new Error('transient')
      return 'ok'
    })
    expect(result.succeeded).toBe(1)
    expect(attempts).toBe(2)

    const controller = new AbortController()
    const cancelling = new Executor({ concurrency: 1, signal: controller.signal })
    controller.abort()
    const aborted = await cancelling.run([1, 2], () => 1)
    expect(aborted.aborted).toBe(true)
    expect(aborted.failed).toBe(2)
  })
})
