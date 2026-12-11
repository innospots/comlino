import { describe, expect, it } from 'vitest'
import { Context } from 'cordis'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import { createEntityId } from '@comlino/core/id'
import {
  createOrm,
  DatabaseService,
  TenantEntity,
  TenantRepository,
  predicateToFilter,
  type Orm,
  type EntityClassLike
} from '@comlino/core/database'

/**
 * A data policy predicate names fields, and every named field must exist on the
 * entity it filters.
 *
 * `validatePredicate` checks the *shape* of a path (identifier segments, known
 * operators), which cannot know an entity's properties. A typo, or a path walking
 * into prototype internals, therefore reached the query builder, where the outcome
 * depends on the ORM and dialect: dropping the condition silently widens the
 * result set, which is the one failure a scope filter must never have.
 */

@Entity({ tableName: 'pred_probe' })
class ProbeEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  probeId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'prb'
  }

  @Property({ type: 'string', length: 128 })
  name!: string
}

let orm: Orm

async function setup(): Promise<{ repository: TenantRepository<ProbeEntity>; context: AuthorizationContext }> {
  orm = await createOrm({
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    entities: [ProbeEntity] as EntityClassLike[],
    memory: true
  })
  const db = new DatabaseService(new Context(), orm)
  await db.createSchema()
  const repository = new TenantRepository<ProbeEntity>(db, {
    entity: ProbeEntity,
    resource: 'test.probe:list',
    idField: 'probeId',
    updatableFields: ['name'],
    allowedSorts: ['name']
  })
  const context = {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal: { id: 'u1', kind: 'user' },
    scope: { type: 'tenant', tenantId: 't1' },
    locale: 'en-US',
    timezone: 'UTC',
    resource: 'test.probe:list',
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
  return { repository, context }
}

describe('predicate field validation', () => {
  it('rejects a predicate naming a field the entity does not have', async () => {
    const { repository, context } = await setup()
    try {
      // A typo in a data policy must fail loudly: silently dropping the condition
      // would return rows the policy meant to exclude.
      await expect(
        repository.find(
          { ...context, rowPredicate: { field: 'noSuchField', op: 'eq', values: ['x'] } },
          { name: 'a' }
        )
      ).rejects.toThrow()
    } finally {
      await orm.close(true)
    }
  })

  it('rejects a predicate path that walks into prototype internals', async () => {
    const { repository, context } = await setup()
    try {
      for (const field of ['__proto__', 'tenantId.__proto__', 'constructor.prototype']) {
        await expect(
          repository.find({ ...context, rowPredicate: { field, op: 'eq', values: ['x'] } }, {})
        ).rejects.toThrow()
        expect(({} as Record<string, unknown>).polluted).toBeUndefined()
      }
    } finally {
      await orm.close(true)
    }
  })

  it('still accepts a real field and the empty tautology', async () => {
    const { repository, context } = await setup()
    try {
      expect(await repository.find(context, {})).toEqual([])
      expect(predicateToFilter({ op: 'and', children: [] })).toEqual({ $and: [] })
      await expect(
        repository.find({ ...context, rowPredicate: { field: 'name', op: 'eq', values: ['x'] } }, {})
      ).resolves.toEqual([])
    } finally {
      await orm.close(true)
    }
  })
})
