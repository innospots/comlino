import { Context } from 'cordis'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { describe, expect, it } from 'vitest'
import {
  VERIFIED_DATA_SCOPE_BRAND,
  type VerifiedDataScope
} from '@comlino/base'
import { createEntityId } from '@comlino/core/id'
import {
  ApplicationScopedEntity,
  BaseEntity,
  DatabaseService,
  ProjectEntity,
  TenantEntity,
  WorkspaceEntity,
  createOrm,
  entityScopeOf
} from '@comlino/core/database'
import type { DatabaseConfig } from '@comlino/core/config'

const databaseConfig: DatabaseConfig = {
  driver: 'sqlite',
  connection: { filename: ':memory:' },
  options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
}

@Entity({ tableName: 'test_tenant_note' })
class TenantNoteEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  noteId: string = createEntityId(this.constructor as unknown as { idPrefix(): string })

  static override idPrefix(): string {
    return 'tnt'
  }

  @Property({ type: 'string', length: 128 })
  title!: string
}

@Entity({ tableName: 'test_workspace_note' })
class WorkspaceNoteEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  noteId: string = createEntityId(this.constructor as unknown as { idPrefix(): string })

  static override idPrefix(): string {
    return 'wnt'
  }

  @Property({ type: 'string', length: 128 })
  title!: string
}

@Entity({ tableName: 'test_global_note' })
class GlobalNoteEntity extends ApplicationScopedEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  noteId: string = createEntityId(this.constructor as unknown as { idPrefix(): string })

  static override idPrefix(): string {
    return 'gnt'
  }

  @Property({ type: 'string', length: 128 })
  title!: string
}

@Entity({ tableName: 'test_base_note' })
class PlainNoteEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  noteId: string = createEntityId(this.constructor as unknown as { idPrefix(): string })

  static override idPrefix(): string {
    return 'pnt'
  }

  @Property({ type: 'string', length: 128 })
  title!: string
}

function verified(level: 'tenant' | 'workspace' | 'project', ids: { tenantId: string; workspaceId?: string; projectId?: string }): VerifiedDataScope {
  return {
    level,
    ...ids,
    version: 1,
    [VERIFIED_DATA_SCOPE_BRAND]: true
  } as VerifiedDataScope
}

async function setup() {
  const orm = await createOrm({
    database: databaseConfig,
    entities: [TenantNoteEntity, WorkspaceNoteEntity, GlobalNoteEntity, PlainNoteEntity],
    memory: true
  })
  const db = new DatabaseService(new Context(), orm)
  await db.createSchema()
  return { orm, db }
}

describe('entityScopeOf resolves scope from inheritance only', () => {
  it('maps tenant/workspace/project/global bases', () => {
    expect(entityScopeOf(TenantNoteEntity)).toMatchObject({ level: 'tenant', fields: { tenantId: 'tenantId' } })
    expect(entityScopeOf(WorkspaceNoteEntity)).toMatchObject({
      level: 'workspace',
      fields: { tenantId: 'tenantId', workspaceId: 'workspaceId' }
    })
    expect(entityScopeOf(GlobalNoteEntity)).toMatchObject({
      level: 'global',
      fields: { applicationId: 'applicationId' }
    })
    expect(entityScopeOf(PlainNoteEntity)).toMatchObject({ level: 'global', fields: {} })
    expect(entityScopeOf(ProjectEntity)).toMatchObject({ level: 'project' })
  })
})

describe('DataRepository', () => {
  it('adds tenant conditions to tenant entities and fills scope on create', async () => {
    const { orm, db } = await setup()
    const t1 = db.repository(TenantNoteEntity, verified('tenant', { tenantId: 't1' }), {
      idField: 'noteId',
      creatableFields: ['title'],
      updatableFields: ['title']
    })
    const row = await t1.create({ title: 'Hello' })
    expect(row.tenantId).toBe('t1')
    await expect(t1.create({ title: 'Bad', tenantId: 't2' })).rejects.toThrow(/scope field is server-assigned/)
    const t2 = db.repository(TenantNoteEntity, verified('tenant', { tenantId: 't2' }), {
      idField: 'noteId',
      creatableFields: ['title']
    })
    expect(await t2.count()).toBe(0)
    await expect(t2.findById(row.noteId)).rejects.toThrow(/RESOURCE.NOT_FOUND/)
    await orm.close(true)
  })

  it('rejects a forged or shallow data scope', async () => {
    const { orm, db } = await setup()
    expect(() =>
      db.repository(
        TenantNoteEntity,
        { level: 'tenant', tenantId: 't1', version: 0 } as unknown as VerifiedDataScope,
        { idField: 'noteId' }
      )
    ).toThrow(/AUTH.FORBIDDEN/)
    expect(() =>
      db.repository(WorkspaceNoteEntity, verified('tenant', { tenantId: 't1' }), { idField: 'noteId' })
    ).toThrow(/AUTH.FORBIDDEN/)
    expect(() =>
      db.repository(GlobalNoteEntity, verified('tenant', { tenantId: 't1' }), { idField: 'noteId' })
    ).toThrow(/AUTH.FORBIDDEN/)
    expect(() =>
      db.globalRepository(WorkspaceNoteEntity, { idField: 'noteId' })
    ).toThrow(/AUTH.FORBIDDEN/)
    await orm.close(true)
  })

  it('globalRepository never adds tenant conditions and keeps applicationId boundary', async () => {
    const { orm, db } = await setup()
    const a = db.globalRepository(GlobalNoteEntity, { idField: 'noteId', applicationId: 'app-a' })
    const b = db.globalRepository(GlobalNoteEntity, { idField: 'noteId', applicationId: 'app-b' })
    const row = await a.create({ title: 'Catalog' })
    expect(row.applicationId).toBe('app-a')
    expect(await a.count()).toBe(1)
    expect(await b.count()).toBe(0)
    await orm.close(true)
  })

  it('workspace entities work at workspace or project scope, not tenant', async () => {
    const { orm, db } = await setup()
    const ws = db.repository(
      WorkspaceNoteEntity,
      verified('workspace', { tenantId: 't1', workspaceId: 'w1' }),
      { idField: 'noteId', creatableFields: ['title'] }
    )
    const row = await ws.create({ title: 'Space' })
    expect(row.tenantId).toBe('t1')
    expect(row.workspaceId).toBe('w1')
    const other = db.repository(
      WorkspaceNoteEntity,
      verified('project', { tenantId: 't1', workspaceId: 'w2', projectId: 'p1' }),
      { idField: 'noteId' }
    )
    expect(await other.count()).toBe(0)
    await orm.close(true)
  })

  it('runAsSystem requires a reason and bypasses scope deliberately', async () => {
    const { orm, db } = await setup()
    const t1 = db.repository(TenantNoteEntity, verified('tenant', { tenantId: 't1' }), {
      idField: 'noteId',
      creatableFields: ['title']
    })
    const t2 = db.repository(TenantNoteEntity, verified('tenant', { tenantId: 't2' }), {
      idField: 'noteId',
      creatableFields: ['title']
    })
    await t1.create({ title: 'T1' })
    await t2.create({ title: 'T2' })
    await expect(
      db.runAsSystem({ reason: '   ', actor: { id: 'system', kind: 'system' } }, async () => 1)
    ).rejects.toThrow(/reason/)
    const all = await db.runAsSystem(
      { reason: 'billing rollup', actor: { id: 'system', kind: 'system' } },
      async (system) => system.repository(TenantNoteEntity, { idField: 'noteId' }).count()
    )
    expect(all).toBe(2)
    await orm.close(true)
  })
})
