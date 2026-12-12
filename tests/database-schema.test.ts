import { portalRealmEntities } from '@comlino/portal'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createOrm, isPowerOfTwo, splitSqlStatements, type EntityClassLike, type Orm } from '@comlino/core/database'
import { consoleEntities } from '@comlino/console'

const schemaRoot = join(process.cwd(), 'schemas', 'database')
const templateRoot = join(process.cwd(), 'packages', 'cli', 'templates', 'database')
let orm: Orm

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
})

afterAll(async () => {
  await orm.close(true)
})

describe('database schema artifacts', () => {
  it('applies the SQLite console DDL and framework migration table', async () => {
    const connection = orm.em.getConnection()
    for (const file of ['001_console_schema.sql', '002_framework_migration.sql']) {
      const sql = await readFile(join(schemaRoot, 'sqlite', 'ddl', file), 'utf8')
      for (const statement of splitSqlStatements(sql)) await connection.execute(statement)
    }
    const tables = (await connection.execute(
      "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name"
    )) as Array<{ name: string }>
    const names = tables.map((table) => table.name)
    expect(names).toContain('adm_user')
    expect(names).toContain('ptl_user')
    expect(names).toContain('ptl_tenant')
    expect(names).toContain('ptl_workspace_member')
    expect(names).toContain('cm_extension_migration')
    expect(names).toHaveLength(27)
  })

  it('executes the SQLite seed DML idempotently', async () => {
    const connection = orm.em.getConnection()
    const dml = await readFile(join(schemaRoot, 'sqlite', 'dml', '001_console_seed.sql'), 'utf8')
    for (const statement of splitSqlStatements(dml)) await connection.execute(statement)
    for (const statement of splitSqlStatements(dml)) await connection.execute(statement)
    const dictionaries = (await connection.execute(
      "select items from cm_dictionary where application_id = 'example-saas'"
    )) as Array<{ items: string }>
    const settings = (await connection.execute(
      "select count(*) as count from cm_setting where application_id = 'example-saas'"
    )) as Array<{ count: number }>
    expect(dictionaries).toHaveLength(2)
    for (const dictionary of dictionaries) expect(JSON.parse(dictionary.items)).toHaveLength(3)
    expect(Number(settings[0]?.count)).toBe(2)
  })

  it('keeps CLI scaffold database templates in sync', async () => {
    for (const dialect of ['sqlite', 'mysql', 'postgresql']) {
      for (const kind of ['ddl', 'dml']) {
        for (const file of ['001_console_schema.sql', '002_framework_migration.sql', '001_console_seed.sql']) {
          const source = join(schemaRoot, dialect, kind, file)
          if (!existsSync(source)) continue
          expect(await readFile(join(templateRoot, dialect, kind, file), 'utf8')).toBe(
            await readFile(source, 'utf8')
          )
        }
      }
    }
  })

  it('keeps MySQL/PostgreSQL DDL table and index catalogs in sync', async () => {
    for (const dialect of ['mysql', 'postgresql']) {
      const ddl = await readFile(join(schemaRoot, dialect, 'ddl', '001_console_schema.sql'), 'utf8')
      const tables = [...ddl.matchAll(/^create table [`"]([^`"]+)[`"]/gm)].map((match) => match[1]!)
      expect(tables).toHaveLength(26)
      const indexes = [...ddl.matchAll(/^create (?:unique )?index [`"]([^`"]+)[`"]/gm)].map((match) => match[1]!)
      expect(indexes).toHaveLength(65)
      expect(indexes).toContain('adm_credential_application_id_type_identifier_unique')
      expect(indexes).toContain('ptl_credential_application_id_type_identifier_unique')
      expect(indexes).toContain('cm_setting_application_id_realm_scope_key_key_unique')
      const max = dialect === 'mysql' ? 64 : 63
      expect(Math.max(...indexes.map((name) => name.length))).toBeLessThanOrEqual(max)
      expect(new Set(indexes).size).toBe(indexes.length)
      const lengths = [...ddl.matchAll(/varchar\((\d+)\)/g)].map((match) => Number(match[1]))
      expect(lengths.length).toBeGreaterThan(0)
      expect(lengths.every((length) => isPowerOfTwo(length))).toBe(true)
    }
  })
})
