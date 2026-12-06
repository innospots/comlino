import { Context } from '@comlino/core/runtime'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { DatabaseConfig } from '@comlino/core/config'
import { createOrm, DatabaseService, MigrationCatalog, MigrationRunner } from '@comlino/core/database'

/**
 * Optional live-database migration tests.
 *
 * Set COMLINO_TEST_MYSQL_URL / COMLINO_TEST_POSTGRES_URL to a disposable
 * database in CI. The suite is skipped locally when no URL is supplied.
 */
const mysqlUrl = process.env.COMLINO_TEST_MYSQL_URL
const postgresUrl = process.env.COMLINO_TEST_POSTGRES_URL
const dirs: string[] = []

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

function databaseConfig(url: string, driver: 'mysql' | 'postgresql'): DatabaseConfig {
  const parsed = new URL(url)
  const database = parsed.pathname.replace(/^\/+/, '')
  if (!database) throw new Error(`${driver} test URL must include a database path`)
  return {
    driver,
    connection: {
      host: parsed.hostname,
      port: Number(parsed.port || (driver === 'mysql' ? 3306 : 5432)),
      database,
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      tls: parsed.searchParams.get('tls') === 'true'
    },
    pool: { max: 2 }
  }
}

async function runProbe(url: string, driver: 'mysql' | 'postgresql'): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), `comlino-${driver}-migration-`))
  dirs.push(root)
  await mkdir(join(root, driver), { recursive: true })
  await writeFile(
    join(root, driver, '001_probe.sql'),
    'create table comlino_dialect_probe (id varchar(32) primary key not null);'
  )
  const config = databaseConfig(url, driver)
  const orm = await createOrm({
    database: config,
    entities: [],
    // The migration catalog owns its own table; no domain entities are needed.
    overrides: { discovery: { warnWhenNoEntities: false } }
  })
  const db = new DatabaseService(new Context(), orm)
  try {
    const catalog = new MigrationCatalog()
    catalog.add({ extensionId: `example.${driver}`, directory: root })
    const runner = new MigrationRunner(db, catalog, config)
    const first = await runner.run({ dialect: driver })
    expect(first.applied).toHaveLength(1)
    const second = await runner.run({ dialect: driver })
    expect(second.applied).toHaveLength(0)
    expect(second.skipped).toHaveLength(1)
    await db.raw.em.getConnection().execute('drop table if exists comlino_dialect_probe')
  } finally {
    await orm.close(true).catch(() => undefined)
  }
}

describe.skipIf(!mysqlUrl)('MySQL migration integration', () => {
  it('applies and skips a real MySQL migration', async () => {
    await runProbe(mysqlUrl!, 'mysql')
  })
})

describe.skipIf(!postgresUrl)('PostgreSQL migration integration', () => {
  it('applies and skips a real PostgreSQL migration', async () => {
    await runProbe(postgresUrl!, 'postgresql')
  })
})
