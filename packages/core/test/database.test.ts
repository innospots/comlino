import { Context } from 'cordis'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createEntityId } from '@comlino/core/id'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import type { DatabaseConfig } from '@comlino/core/config'
import {
  TenantEntity,
  WorkspaceEntity,
  createOrm,
  DatabaseService,
  TenantRepository,
  WorkspaceRepository,
  MigrationCatalog,
  MigrationRunner,
  splitSqlStatements
} from '@comlino/core/database'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

@Entity({ tableName: 'test_customer' })
class CustomerEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  customerId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'cus'
  }

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 32 })
  status = 'ACTIVE'

  @Property({ type: 'datetime', nullable: true })
  deletedAt?: Date

  @Property({ version: true, type: 'integer' })
  version = 0
}

@Entity({ tableName: 'test_workspace_probe' })
class WorkspaceProbeEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  probeId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'wpr'
  }

  @Property({ type: 'string', length: 128 })
  name!: string
}

const databaseConfig: DatabaseConfig = {
  driver: 'sqlite',
  connection: { filename: ':memory:' },
  options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
}

function authz(tenantId = 't1', resource = 'crm.customer:list'): AuthorizationContext {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'req-1',
    traceId: 'trace-1',
    principal: { id: 'u1', kind: 'user' },
    scope: { type: 'tenant', tenantId },
    locale: 'en-US',
    timezone: 'UTC',
    resource,
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

async function setup() {
  const orm = await createOrm({ database: databaseConfig, entities: [CustomerEntity], memory: true })
  const ctx = new Context()
  const db = new DatabaseService(ctx, orm)
  await db.createSchema()
  const repo = new TenantRepository(db, {
    entity: CustomerEntity,
    resource: 'crm.customer:list',
    idField: 'customerId',
    updatableFields: ['name', 'status'],
    creatableFields: ['name', 'status']
  })
  return { orm, db, repo }
}

describe('entity inheritance and scoped repository', () => {
  it('fills tenant and audit fields from the trusted context', async () => {
    const { orm, repo } = await setup()
    const created = await repo.create(authz(), { name: 'Acme', tenantId: 'evil', customerId: 'forced', createdBy: 'attacker' })
    expect(created.tenantId).toBe('t1')
    expect(created.createdBy).toBe('u1')
    expect(created.customerId).not.toBe('forced')
    expect(created.version).toBe(0)
    expect(created.customerId).toMatch(/^cus_[0-9a-z]{12}$/)
    expect(created.customerId).toHaveLength(16)
    await orm.close(true)
  })

  it('hides cross-tenant rows and prevents scope changes', async () => {
    const { orm, repo } = await setup()
    const created = await repo.create(authz('t1'), { name: 'Acme' })
    await expect(repo.findById(authz('t2'), created.customerId)).rejects.toThrow(/RESOURCE.NOT_FOUND/)
    await expect(repo.update(authz('t1'), created.customerId, { tenantId: 't2' })).rejects.toThrow(/RESOURCE.CONFLICT/)
    await expect(repo.update(authz('t1'), created.customerId, { createdBy: 'x' })).rejects.toThrow(/RESOURCE.CONFLICT/)
    const updated = await repo.update(authz('t1'), created.customerId, { name: 'Acme 2' })
    expect(updated.name).toBe('Acme 2')
    expect(updated.updatedBy).toBe('u1')
    await orm.close(true)
  })

  it('filters by row predicate and paginates deterministically', async () => {
    const { orm, repo } = await setup()
    await repo.create(authz('t1'), { name: 'Alpha', status: 'ACTIVE' })
    await repo.create(authz('t1'), { name: 'Beta', status: 'DISABLED' })
    await repo.create(authz('t1'), { name: 'Gamma', status: 'ACTIVE' })
    await repo.create(authz('t2'), { name: 'Other', status: 'ACTIVE' })
    const active: AuthorizationContext = {
      ...authz('t1'),
      rowPredicate: { field: 'status', op: 'eq', values: ['ACTIVE'] }
    }
    const page = await repo.page(active, { page: 1, pageSize: 1, sort: [{ field: 'name', direction: 'asc' }] })
    expect(page.total).toBe(2)
    expect(page.items[0]?.name).toBe('Alpha')
    const second = await repo.page(active, { page: 2, pageSize: 1, sort: [{ field: 'name', direction: 'asc' }] })
    expect(second.items[0]?.name).toBe('Gamma')
    await orm.close(true)
  })

  it('enforces optimistic locking and soft delete', async () => {
    const { orm, repo } = await setup()
    const created = await repo.create(authz(), { name: 'Acme' })
    const updated = await repo.update(authz(), created.customerId, { name: 'Acme 2' }, { expectedVersion: 0 })
    expect(updated.version).toBe(1)
    await expect(
      repo.update(authz(), created.customerId, { name: 'Acme 3' }, { expectedVersion: 0 })
    ).rejects.toThrow(/CONFLICT/)
    expect(await repo.delete(authz(), created.customerId)).toBe(true)
    await expect(repo.findById(authz(), created.customerId)).rejects.toThrow(/RESOURCE.NOT_FOUND/)
    expect(await repo.count(authz())).toBe(0)
    const withDeleted = await repo.findById(authz(), created.customerId, { includeDeleted: true })
    expect(withDeleted.deletedAt).toBeInstanceOf(Date)
    await orm.close(true)
  })

  it('rolls back the whole transaction on failure', async () => {
    const { orm, db, repo } = await setup()
    await expect(
      db.transaction(authz(), async () => {
        await repo.create(authz(), { name: 'RolledBack' })
        throw new Error('boom')
      })
    ).rejects.toThrow('boom')
    expect(await repo.count(authz())).toBe(0)
    await db.transaction(authz(), async () => {
      await repo.create(authz(), { name: 'Committed' })
    })
    expect(await repo.count(authz())).toBe(1)
    await orm.close(true)
  })

  it('rejects a mismatched authorization resource', async () => {
    const { orm, repo } = await setup()
    await expect(repo.create(authz('t1', 'other.resource:create'), { name: 'X' })).rejects.toThrow(/AUTH.FORBIDDEN/)
    await orm.close(true)
  })
})

describe('migrations', () => {
  it('keeps semicolons inside PostgreSQL dollar-quoted bodies', () => {
    const statements = splitSqlStatements(`
      create function demo() returns void as $$
      begin
        perform 1;
        perform 2;
      end;
      $$ language plpgsql;
      create table demo_table (id integer);
    `)
    expect(statements).toHaveLength(2)
    expect(statements[0]).toContain('perform 1;')
    expect(statements[1]).toContain('create table demo_table')
  })

  it('uses a file lock for SQLite migration runs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-sqlite-lock-'))
    dirs.push(root)
    const filename = join(root, 'application.db')
    const fileConfig: DatabaseConfig = {
      driver: 'sqlite',
      connection: { filename },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    }
    const orm = await createOrm({ database: fileConfig, entities: [CustomerEntity] })
    const db = new DatabaseService(new Context(), orm)
    const catalog = new MigrationCatalog()
    const runner = new MigrationRunner(db, catalog, fileConfig)
    await writeFile(`${filename}.migration.lock`, 'held')
    await expect(runner.run({ dialect: 'sqlite' })).rejects.toThrow(/acquire migration lock/)
    await rm(`${filename}.migration.lock`)
    await expect(runner.run({ dialect: 'sqlite' })).resolves.toMatchObject({ applied: [], failed: [] })
    await expect(import('node:fs/promises').then(({ access }) => access(`${filename}.migration.lock`))).rejects.toThrow()
    await orm.close(true)
  })

  it('applies each logical migration once and detects checksum drift', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-migrations-'))
    dirs.push(root)
    await mkdir(join(root, 'sqlite'), { recursive: true })
    const file = join(root, 'sqlite', '001_customer.sql')
    await writeFile(file, 'create table test_migration_customer (id varchar(36) primary key, name varchar(128));')
    const orm = await createOrm({ database: databaseConfig, entities: [CustomerEntity], memory: true })
    const db = new DatabaseService(new Context(), orm)
    const catalog = new MigrationCatalog()
    catalog.add({ extensionId: 'example.customer', directory: root })
    const runner = new MigrationRunner(db, catalog, databaseConfig)
    const first = await runner.run({ dialect: 'sqlite' })
    expect(first.applied).toHaveLength(1)
    const second = await runner.run({ dialect: 'sqlite' })
    expect(second.applied).toHaveLength(0)
    expect(second.skipped).toHaveLength(1)
    expect(await db.raw.em.getConnection().execute('select count(*) as c from test_migration_customer')).toBeDefined()

    await writeFile(file, 'create table test_migration_customer (id varchar(36) primary key, name varchar(255));')
    await expect(runner.run({ dialect: 'sqlite' })).rejects.toThrow(/Checksum mismatch/)
    await orm.close(true)
  })
})

describe('scoped repository boundary', () => {
  it('adds configured scope and never returns rows outside it', async () => {
    const { orm, db } = await setup()
    const t1 = db.boundaryRepository(CustomerEntity, { tenantId: 't1' })
    const t2 = db.boundaryRepository(CustomerEntity, { tenantId: 't2' })
    const row = await t1.create({ name: 'Scoped' })
    expect(row.tenantId).toBe('t1')
    expect(await t1.findOne({ customerId: row.customerId })).not.toBeNull()
    expect(await t2.findOne({ customerId: row.customerId })).toBeNull()
    expect(await t1.count()).toBe(1)
    expect(await t2.count()).toBe(0)
    await orm.close(true)
  })

  it('rejects a create whose payload scope differs from the boundary', async () => {
    const { orm, db } = await setup()
    const t1 = db.boundaryRepository(CustomerEntity, { tenantId: 't1' })
    const t2 = db.boundaryRepository(CustomerEntity, { tenantId: 't2' })
    await expect(t1.create({ name: 'Forged', tenantId: 't2' })).rejects.toThrow(/scope mismatch|CONFLICT/)
    expect(await t2.count()).toBe(0)
    await orm.close(true)
  })

  it('rejects creating a workspace row from tenant scope', async () => {
    const orm = await createOrm({
      database: databaseConfig,
      entities: [CustomerEntity, WorkspaceProbeEntity],
      memory: true
    })
    const db = new DatabaseService(new Context(), orm)
    await db.createSchema()
    const repo = new WorkspaceRepository(db, {
      entity: WorkspaceProbeEntity,
      resource: 'test.probe:list',
      idField: 'probeId',
      creatableFields: ['name']
    })
    await expect(repo.create(authz('t1', 'test.probe:list'), { name: 'NoWorkspace' })).rejects.toThrow(/AUTH.FORBIDDEN/)
    expect(await db.boundaryRepository(WorkspaceProbeEntity, {}).count()).toBe(0)
    await orm.close(true)
  })
})
