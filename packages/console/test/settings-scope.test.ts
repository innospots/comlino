import { portalRealmEntities } from '@comlino/portal'
import { Context } from 'cordis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import { createOrm, DatabaseService, type EntityClassLike, type Orm } from '@comlino/core/database'
import { SettingRepository, SettingsService, consoleEntities } from '@comlino/console'
import type { ContributionSnapshot } from '@comlino/core/runtime'

/**
 * Settings scope escalation.
 *
 * `system.setting:update` is a **tenant**-scoped resource, but the update route
 * accepts `scope: 'app'`, which writes a value shared by every tenant. That
 * combination would let one tenant's administrator change another tenant's
 * effective configuration, so it must be refused.
 */

let orm: Orm
let db: DatabaseService

const snapshot = {
  settings: [
    {
      namespace: 'console',
      key: 'locale.default',
      type: 'string',
      defaultValue: 'zh-CN',
      scopes: ['application', 'tenant', 'user'],
      labelKey: 'console.setting.locale.default'
    },
    {
      namespace: 'console',
      key: 'file.maxBytes',
      type: 'number',
      defaultValue: 1024,
      scopes: ['application'],
      labelKey: 'console.setting.file.maxBytes',
      securityFloor: true
    }
  ]
} as unknown as ContributionSnapshot

beforeAll(async () => {
  orm = await createOrm({
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    entities: consoleEntities('portal', portalRealmEntities, { tenantProfile: true }) as EntityClassLike[],
    memory: true
  })
  db = new DatabaseService(new Context(), orm)
  await db.createSchema()
})

afterAll(async () => {
  await orm.close(true)
})

function contextFor(scope: AuthorizationContext['scope'], resource = 'system.setting:update') {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal: { id: 'u1', kind: 'user' },
    scope,
    locale: 'en-US',
    timezone: 'UTC',
    resource,
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

describe('settings scope', () => {
  it('does not expose secret setting defaults in list responses', async () => {
    const secretSnapshot = { settings: [{ namespace: 'private', key: 'token', type: 'string', defaultValue: 'sensitive-default', scopes: ['application'], labelKey: 'token', secret: true }] } as unknown as ContributionSnapshot
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot: secretSnapshot })
    const [view] = await settings.list({})
    expect(view?.secret).toBe(true)
    expect(view?.value).toBeUndefined()
  })
  it('allows an admin at system scope to update only their own preference', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'admin', repository: new SettingRepository(db, { applicationId: 'app', realm: 'admin' }), snapshot })
    const actor = { ...contextFor({ type: 'system' }, 'admin.profile.setting:update'), realm: 'admin' } as AuthorizationContext
    await expect(settings.set({ key: 'console.locale.default', scopeKey: 'user', userId: 'u1', value: 'en-US', actor })).resolves.toBeUndefined()
    expect((await settings.list({ userId: 'u1' })).find((item) => item.key === 'console.locale.default')?.value).toBe('en-US')
    await expect(settings.set({ key: 'console.locale.default', scopeKey: 'user', userId: 'u2', value: 'en-US', actor })).rejects.toThrow(/FORBIDDEN/)
    const portalActor = contextFor({ type: 'system' }, 'profile.setting:update')
    const portal = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    await expect(portal.set({ key: 'console.locale.default', scopeKey: 'user', userId: 'u1', value: 'en-US', actor: portalActor })).rejects.toThrow(/FORBIDDEN/)
  })
  it('refuses to write application-wide settings from a tenant scope', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    const tenantContext = contextFor({ type: 'tenant', tenantId: 't1' })
    // A tenant administrator must not be able to change configuration that every
    // other tenant inherits.
    await expect(
      settings.set({
        key: 'console.locale.default',
        scopeKey: 'app',
        value: 'en-US',
        actor: tenantContext
      })
    ).rejects.toThrow(/FORBIDDEN|application scope/)
  })

  it('allows tenant and user scopes inside the caller tenant', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    const tenantContext = contextFor({ type: 'tenant', tenantId: 't1' })
    await expect(
      settings.set({
        key: 'console.locale.default',
        scopeKey: 'tenant',
        tenantId: 't1',
        value: 'en-US',
        actor: tenantContext
      })
    ).resolves.toBeUndefined()

    const resolved = await settings.list({ tenantId: 't1' })
    expect(resolved.find((item) => item.key === 'console.locale.default')?.value).toBe('en-US')

    // Another tenant still sees the application default.
    const other = await settings.list({ tenantId: 't2' })
    expect(other.find((item) => item.key === 'console.locale.default')?.value).toBe('zh-CN')
  })

  it('refuses a tenant scope that does not match the selected tenant', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    const tenantContext = contextFor({ type: 'tenant', tenantId: 't1' })
    await expect(
      settings.set({
        key: 'console.locale.default',
        scopeKey: 'tenant',
        tenantId: 't2',
        value: 'en-US',
        actor: tenantContext
      })
    ).rejects.toThrow(/FORBIDDEN|NOT_FOUND|tenant/)
  })

  it('keeps the security floor: an application-only setting cannot be scoped down', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    const tenantContext = contextFor({ type: 'tenant', tenantId: 't1' })
    await expect(
      settings.set({
        key: 'console.file.maxBytes',
        scopeKey: 'tenant',
        tenantId: 't1',
        value: 10,
        actor: tenantContext
      })
    ).rejects.toThrow(/security floor|cannot be overridden/)
  })
})

it('keeps one setting row and increments its version for concurrent saves', async () => {
  const repository = new SettingRepository(db, { applicationId: 'app', realm: 'portal' })
  const scopeKey = 'app'
  const key = 'console.concurrent'
  await Promise.all(Array.from({ length: 8 }, (_, i) =>
    repository.save({ scopeKey, key, value: { i }, actorId: `actor-${i}` })
  ))
  const row = await repository.findOne(scopeKey, key)
  expect(row?.version).toBe(8)
  expect(row?.updatedBy).toBe(`actor-${(row?.valueJson as { i: number }).i}`)
})
