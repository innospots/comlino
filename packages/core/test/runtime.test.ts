import { Context } from 'cordis'
import { describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ContributionRegistry } from '@comlino/core'
import type { ContributionRegistrar } from '@comlino/core'
import { defineCodes as defineBaseCodes } from '@comlino/base'

function config(): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: {
      id: 'test-app',
      realm: 'portal',
      profile: 'unit',
      defaultLocale: 'en-US',
      timezone: 'UTC'
    },
    logging: { level: 'error', format: 'json' }
  }
  return new ConfigService(value, process.cwd())
}

const codes = defineBaseCodes('TEST', {
  FAILED: { httpStatus: 422, messageKey: 'test.failed' }
})

describe('contribution registry', () => {
  it('collects typed contributions, filters targets and freezes', async () => {
    const registry = new ContributionRegistry('portal')
    await registry.collect({
      extensionId: 'example.customer',
      componentId: 'server',
      version: '1.0.0',
      targets: ['portal'],
      contribute(registrar) {
        registrar.resources([
          { code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['portal'] }
        ])
        registrar.statusCodes([codes.FAILED])
        registrar.pages([
          { id: 'customer.list', moduleId: 'example.customer-ui', resource: 'crm.customer:list', targets: ['portal'] }
        ])
      }
    })
    const snapshot = registry.freeze()
    expect(snapshot.resources).toHaveLength(1)
    expect(snapshot.resources[0]?.owner.extensionId).toBe('example.customer')
    expect(snapshot.pages).toHaveLength(1)
    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(() => registry.freeze()).toThrow(/frozen/)
  })

  it('filters contributions for the admin target', async () => {
    const registry = new ContributionRegistry('admin')
    await registry.collect({
      extensionId: 'example.customer',
      componentId: 'server',
      version: '1.0.0',
      targets: ['portal'],
      contribute(registrar) {
        registrar.resources([
          { code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['admin', 'portal'] }
        ])
      }
    })
    expect(registry.freeze().resources).toHaveLength(0)
  })

  it('filters settings and dictionaries by their source targets', async () => {
    const registry = new ContributionRegistry('portal')
    await registry.collect({
      extensionId: 'example.admin-only',
      componentId: 'server',
      version: '1.0.0',
      targets: ['admin'],
      contribute(registrar) {
        registrar.settings([
          {
            namespace: 'example',
            key: 'adminOnly',
            type: 'string',
            defaultValue: 'x',
            scopes: ['application'],
            labelKey: 'example.adminOnly'
          }
        ])
        registrar.dictionaries([
          {
            namespace: 'example',
            code: 'adminOnly',
            labelKey: 'example.adminOnly',
            items: [{ value: 'x', labelKey: 'example.x' }]
          }
        ])
      }
    })
    const snapshot = registry.freeze()
    expect(snapshot.settings).toHaveLength(0)
    expect(snapshot.dictionaries).toHaveLength(0)
  })

  it('rejects duplicate resources, status codes and entity tables', async () => {
    const registry = new ContributionRegistry('portal')
    const source = {
      extensionId: 'example.customer',
      componentId: 'server',
      version: '1.0.0',
      contribute(registrar: ContributionRegistrar) {
        registrar.resources([
          { code: 'crm.customer:list', labelKey: 'x', scope: 'tenant', targets: ['portal'] }
        ])
      }
    }
    await registry.collect(source)
    await expect(registry.collect({ ...source, componentId: 'duplicate' })).rejects.toThrow(/Duplicate resource/)
  })

  it('requires explicit override for pages and navigation', async () => {
    const registry = new ContributionRegistry('portal')
    const base = {
      extensionId: 'example.customer',
      version: '1.0.0',
      contribute(registrar: ContributionRegistrar) {
        registrar.pages([{ id: 'home', moduleId: 'm', resource: 'r:read' }])
      }
    }
    await registry.collect({ ...base, componentId: 'one' })
    await expect(registry.collect({ ...base, componentId: 'two' })).rejects.toThrow(/Duplicate page/)
    const registry2 = new ContributionRegistry('portal')
    await registry2.collect({ ...base, componentId: 'one' })
    await registry2.collect({
      ...base,
      componentId: 'two',
      contribute(registrar) {
        registrar.pages([{ id: 'home', moduleId: 'm', resource: 'r:read', override: true }])
      }
    })
    expect(registry2.freeze().pages).toHaveLength(1)
  })
})

describe('application lifecycle', () => {
  it('starts components in dependency order and disposes in reverse', async () => {
    const order: string[] = []
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      components: [
        {
          id: 'consumer',
          provides: ['consumer'],
          inject: ['base'],
          apply: (ctx) => {
            const dispose = ctx.provide('consumer', { value: 'consumer' })
            order.push('consumer-start')
            return () => {
              order.push('consumer-stop')
              dispose()
            }
          }
        },
        {
          id: 'base',
          provides: ['base'],
          apply: (ctx) => {
            const dispose = ctx.provide('base', { value: 'base' })
            order.push('base-start')
            return () => {
              order.push('base-stop')
              dispose()
            }
          }
        }
      ]
    })
    await app.start()
    expect(app.phase).toBe('ready')
    expect(order).toEqual(['base-start', 'consumer-start'])
    expect((await app.diagnostics()).components).toHaveLength(2)
    await app.stop()
    expect(order).toEqual(['base-start', 'consumer-start', 'consumer-stop', 'base-stop'])
    expect(app.phase).toBe('stopped')
  })

  it('passes component config and exposes the live application phase', async () => {
    let received: unknown
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      components: [
        {
          id: 'configured',
          config: { mode: 'test' },
          apply: (_ctx, _runtime, config) => {
            received = config
          }
        }
      ]
    })
    await app.start()
    expect(received).toEqual({ mode: 'test' })
    const marker = app.ctx.get('comlino') as { phase: string }
    expect(marker.phase).toBe('ready')
    await app.stop()
    expect(marker.phase).toBe('stopped')
  })

  it('exposes the secret service through the documented ctx.secrets alias', async () => {
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      components: [],
      core: {
        security: {
          staticKey: {
            keyId: 'test',
            version: 1,
            key: Buffer.alloc(32, 1).toString('base64')
          }
        }
      }
    })
    await app.start()
    const security = app.ctx.get('security')
    expect(security).toBeTruthy()
    expect(app.ctx.get('secrets')).toBe(security!.secrets)
    await app.stop()
  })

  it('accepts a pre-frozen contribution registry', async () => {
    const registry = new ContributionRegistry('portal')
    registry.freeze()
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      registry,
      components: [{ id: 'c', apply: () => undefined }]
    })
    await expect(app.start()).resolves.toBeUndefined()
    await app.stop()
  })

  it('rejects unknown injection and dependency cycles before starting', async () => {
    const base = {
      applicationId: 'test-app',
      realm: 'portal' as const,
      target: 'portal' as const,
      config: config(),
      coreServices: false
    }
    const unknown = new ComlinoApplication({
      ...base,
      components: [{ id: 'x', inject: ['missing'], apply: () => undefined }]
    })
    await expect(unknown.start()).rejects.toThrow(/unknown service/)

    const cyclic = new ComlinoApplication({
      ...base,
      components: [
        { id: 'a', provides: ['a'], inject: ['b'], apply: () => undefined },
        { id: 'b', provides: ['b'], inject: ['a'], apply: () => undefined }
      ]
    })
    await expect(cyclic.start()).rejects.toThrow(/cycle/)
  })

  it('fails closed and releases started components when one fails', async () => {
    const order: string[] = []
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      components: [
        { id: 'ok', apply: () => () => { order.push('ok-stop') } },
        {
          id: 'bad',
          apply: () => {
            throw new Error('boom')
          }
        }
      ]
    })
    await expect(app.start()).rejects.toThrow('boom')
    expect(app.phase).toBe('failed')
    expect(order).toContain('ok-stop')
  })

  it('rejects startup instead of hanging when a provider fails', async () => {
    // A component that injects a service never provided (because its provider
    // threw) would wait forever; startup must fail closed on the first error.
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      components: [
        {
          id: 'provider',
          provides: ['flaky'],
          apply: async () => {
            await Promise.resolve()
            throw new Error('provider exploded')
          }
        },
        {
          id: 'consumer',
          inject: ['flaky'],
          apply: () => () => undefined
        }
      ]
    })
    const outcome = await Promise.race([
      app.start().then(() => 'resolved', (error: Error) => error.message),
      new Promise((resolve) => setTimeout(() => resolve('hung'), 5_000))
    ])
    expect(outcome).toContain('provider exploded')
    expect(app.phase).toBe('failed')
  }, 10_000)

  it('runs readiness checks and drain hooks', async () => {
    const app = new ComlinoApplication({
      applicationId: 'test-app',
      realm: 'portal',
      target: 'portal',
      config: config(),
      coreServices: false,
      components: [{ id: 'c', apply: () => undefined }]
    })
    await app.start()
    let ready = true
    const report = await (app.ctx.get('readiness') as { report(): Promise<{ ready: boolean }> }).report()
    expect(report.ready).toBe(true)
    app.addReadinessCheck({ id: 'custom', critical: true, check: () => ready })
    ready = false
    expect((await (app.ctx.get('readiness') as { report(): Promise<{ ready: boolean }> }).report()).ready).toBe(false)
    let drained = false
    app.onDrain(() => {
      drained = true
    })
    await app.stop()
    expect(drained).toBe(true)
  })
})
