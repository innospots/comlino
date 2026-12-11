import { portalRealmEntities } from '@comlino/portal'
import { Context } from 'cordis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import { createOrm, DatabaseService, type EntityClassLike, type Orm } from '@comlino/core/database'
import { DictionaryService, consoleEntities } from '@comlino/console'
import type { ContributionSnapshot } from '@comlino/core/runtime'

/**
 * Dictionary write scope.
 *
 * `system.dictionary:manage` is a tenant-scoped resource, so a caller
 * administers its own tenant. A write that silently falls back to the
 * application-wide (`scopeKey: 'app'`) dictionary would change what every other
 * tenant reads — the same escalation class as the settings one.
 */

let orm: Orm
let db: DatabaseService

const snapshot = { dictionaries: [] } as unknown as ContributionSnapshot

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

function contextFor(scope: AuthorizationContext['scope']): AuthorizationContext {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal: { id: 'u1', kind: 'user' },
    scope,
    locale: 'en-US',
    timezone: 'UTC',
    resource: 'system.dictionary:manage',
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

const items = [{ value: 'a', labelI18n: { 'zh-CN': 'A' } }]

describe('dictionary write scope', () => {
  it('exposes the label key of a contributed item', async () => {
    const definitions = { dictionaries: [{ namespace: 'audit', code: 'result', labelKey: 'dictionary.result', items: [{ value: 'SUCCESS', labelKey: 'dictionary.result.success' }] }] } as unknown as ContributionSnapshot
    const dictionaries = new DictionaryService({ applicationId: 'label-test', db, snapshot: definitions })
    await dictionaries.sync()
    const result = await dictionaries.list()
    expect(result[0]?.items[0]).toMatchObject({ value: 'SUCCESS', labelKey: 'dictionary.result.success' })
  })
  it('writes a tenant dictionary without affecting other tenants', async () => {
    const dictionaries = new DictionaryService({ applicationId: 'app', db, snapshot })
    await dictionaries.setItems({
      tenantId: 't1',
      namespace: 'custom',
      code: 'status',
      items,
      actor: contextFor({ type: 'tenant', tenantId: 't1' })
    })

    const t1 = await dictionaries.list('t1')
    expect(t1.some((entry) => entry.namespace === 'custom' && entry.code === 'status')).toBe(true)

    // Another tenant sees the application-scope dictionaries only, i.e. not this one.
    const t2 = await dictionaries.list('t2')
    expect(t2.some((entry) => entry.namespace === 'custom' && entry.code === 'status')).toBe(false)
  })

  it('refuses to write the application dictionary from a tenant scope', async () => {
    const dictionaries = new DictionaryService({ applicationId: 'app', db, snapshot })
    // No tenant id in the input: today this silently becomes `scopeKey: 'app'`.
    await expect(
      dictionaries.setItems({
        namespace: 'custom',
        code: 'global',
        items,
        actor: contextFor({ type: 'tenant', tenantId: 't1' })
      })
    ).rejects.toThrow(/FORBIDDEN|tenant/)
  })

  it('refuses a tenant id that is not the caller selected tenant', async () => {
    const dictionaries = new DictionaryService({ applicationId: 'app', db, snapshot })
    await expect(
      dictionaries.setItems({
        tenantId: 't2',
        namespace: 'custom',
        code: 'cross',
        items,
        actor: contextFor({ type: 'tenant', tenantId: 't1' })
      })
    ).rejects.toThrow(/FORBIDDEN|tenant/)
  })
})
