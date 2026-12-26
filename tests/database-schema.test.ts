import { portalRealmEntities } from '@comlino/portal'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createOrm, isPowerOfTwo, splitSqlStatements, type EntityClassLike, type Orm } from '@comlino/core/database'
import { consoleEntities } from '@comlino/console'

const schemaRoot = join(process.cwd(), 'schemas', 'database')
const latestRoot = join(schemaRoot, 'latest')
const versionsRoot = join(schemaRoot, 'versions')
const templateRoot = join(process.cwd(), 'packages', 'cli', 'templates', 'database')
const dialects = ['sqlite', 'mysql', 'postgresql'] as const

interface LatestManifest {
  schemaVersion: number
  versionId: string | null
  generatedBy: string
  dialects: string[]
  files: Record<string, Record<string, string>>
}

interface VersionManifest {
  id: string
  schemaVersion: number
  date: string
  description: string
  fromSchemaVersion: number
  toSchemaVersion: number
  breaking: boolean
  files: Record<string, string>
  checksums: Record<string, string>
}

interface VersionIndexEntry {
  id: string
  schemaVersion: number
  date: string
  fromSchemaVersion: number
  toSchemaVersion: number
  breaking: boolean
  manifest: string
  checksums: Record<string, string>
}

interface VersionIndex {
  schemaVersion: number
  latestVersion: string | null
  versions: VersionIndexEntry[]
}

let orm: Orm

const checksum = (content: string | Buffer) => `sha256:${createHash('sha256').update(content).digest('hex')}`

async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await readFile(path, 'utf8')) as T
}

async function filesUnder(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files: string[] = []
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) files.push(...(await filesUnder(join(directory, entry.name), relative)))
    else files.push(relative)
  }
  return files.sort()
}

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
  it('applies the SQLite latest console DDL and framework migration table', async () => {
    const connection = orm.em.getConnection()
    for (const file of ['001_console_schema.sql', '002_framework_migration.sql']) {
      const sql = await readFile(join(latestRoot, 'sqlite', 'ddl', file), 'utf8')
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
    expect(names).toContain('cm_otp')
    expect(names).toHaveLength(28)
    const sessionColumns = (await connection.execute('pragma table_info(ptl_session)')) as Array<{ name: string }>
    expect(sessionColumns.map((column) => column.name)).toEqual(expect.arrayContaining([
      'tenant_id',
      'workspace_id',
      'project_id',
      'scope_version',
      'scope_updated_at'
    ]))
    const otpColumns = (await connection.execute('pragma table_info(cm_otp)')) as Array<{ name: string }>
    expect(otpColumns.map((column) => column.name)).toEqual(expect.arrayContaining([
      'otp_id',
      'realm',
      'channel',
      'target',
      'code_hash',
      'attempts',
      'expires_at'
    ]))
    for (const table of ['adm_user', 'ptl_user']) {
      const userColumns = (await connection.execute(`pragma table_info(${table})`)) as Array<{ name: string }>
      expect(userColumns.map((column) => column.name), table).toContain('password_change_required')
      expect(userColumns.map((column) => column.name), table).toContain('phone_normalized')
    }
    const adminUserColumns = (await connection.execute('pragma table_info(adm_user)')) as Array<{
      name: string
      notnull: number
      dflt_value: string | null
    }>
    const userTypeColumn = adminUserColumns.find((column) => column.name === 'user_type')
    expect(userTypeColumn?.notnull).toBe(1)
    expect(userTypeColumn?.dflt_value).toBe("'opt'")
    expect(adminUserColumns.map((column) => column.name)).toContain('realm')
    const portalUserColumns = (await connection.execute('pragma table_info(ptl_user)')) as Array<{ name: string }>
    expect(portalUserColumns.map((column) => column.name)).not.toContain('user_type')
    expect(portalUserColumns.map((column) => column.name)).not.toContain('realm')
  })

  it('executes the SQLite latest seed DML idempotently', async () => {
    const connection = orm.em.getConnection()
    const dml = await readFile(join(latestRoot, 'sqlite', 'dml', '001_console_seed.sql'), 'utf8')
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

  it('keeps CLI scaffold database templates in sync with latest', async () => {
    const expectedFiles = await filesUnder(latestRoot)
    expect(await filesUnder(templateRoot)).toEqual(expectedFiles)
    for (const file of expectedFiles) {
      expect(await readFile(join(templateRoot, file), 'utf8')).toBe(await readFile(join(latestRoot, file), 'utf8'))
    }
  })

  it('keeps latest manifest checksums in sync with generated artifacts', async () => {
    const manifest = await readJson<LatestManifest>(join(latestRoot, 'manifest.json'))
    expect(manifest.generatedBy).toBe('scripts/generate-db-schema.mjs')
    expect(manifest.dialects).toEqual([...dialects])
    for (const dialect of dialects) {
      const expectedFiles = [
        'ddl/001_console_schema.sql',
        'ddl/002_framework_migration.sql',
        'dml/001_console_seed.sql'
      ]
      expect(Object.keys(manifest.files[dialect] ?? {}).sort()).toEqual(expectedFiles)
      for (const file of expectedFiles) {
        const content = await readFile(join(latestRoot, dialect, file))
        expect(manifest.files[dialect]?.[file]).toBe(checksum(content))
      }
    }
  })

  it('keeps MySQL/PostgreSQL DDL table and index catalogs in sync', async () => {
    for (const dialect of ['mysql', 'postgresql']) {
      const ddl = await readFile(join(latestRoot, dialect, 'ddl', '001_console_schema.sql'), 'utf8')
      const tables = [...ddl.matchAll(/^create table [`"]([^`"]+)[`"]/gm)].map((match) => match[1]!)
      expect(tables).toHaveLength(27)
      const indexes = [...ddl.matchAll(/^create (?:unique )?index [`"]([^`"]+)[`"]/gm)].map((match) => match[1]!)
      expect(indexes).toHaveLength(74)
      expect(indexes).toContain('adm_credential_application_id_type_identifier_unique')
      expect(indexes).toContain('ptl_credential_application_id_type_identifier_unique')
      expect(indexes).toContain('cm_setting_application_id_realm_scope_key_key_unique')
      expect(indexes).toContain('cm_otp_application_id_realm_purpose_channel_target_status_index')
      expect(indexes).toContain('cm_otp_code_hash_index')
      expect(indexes).toContain('adm_user_application_id_phone_normalized_unique')
      expect(indexes).toContain('ptl_user_application_id_email_normalized_unique')
      expect(indexes).toContain('adm_user_user_type_index')
      expect(indexes).toContain('adm_user_realm_index')
      const max = dialect === 'mysql' ? 64 : 63
      expect(Math.max(...indexes.map((name) => name.length))).toBeLessThanOrEqual(max)
      expect(new Set(indexes).size).toBe(indexes.length)
      const lengths = [...ddl.matchAll(/varchar\((\d+)\)/g)].map((match) => Number(match[1]))
      expect(lengths.length).toBeGreaterThan(0)
      expect(lengths.every((length) => isPowerOfTwo(length))).toBe(true)
    }
  })

  it('keeps dated upgrade versions immutable and synced with versions/index.json', async () => {
    const index = await readJson<VersionIndex>(join(versionsRoot, 'index.json'))
    const directories = (await readdir(versionsRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(index.versions.map((version) => version.id)).toEqual(directories)

    let expectedVersion = 0
    for (const entry of index.versions) {
      const directory = join(versionsRoot, entry.id)
      const manifestPath = join(directory, 'manifest.json')
      expect(entry.manifest).toBe(`${entry.id}/manifest.json`)
      const manifest = await readJson<VersionManifest>(manifestPath)
      expect(manifest.id).toBe(entry.id)
      expect(manifest.date).toBe(entry.date)
      expect(entry.id.startsWith(`${manifest.date}_`)).toBe(true)
      expect(manifest.schemaVersion).toBe(expectedVersion + 1)
      expect(manifest.fromSchemaVersion).toBe(expectedVersion)
      expect(manifest.toSchemaVersion).toBe(expectedVersion + 1)
      expect(entry.schemaVersion).toBe(manifest.schemaVersion)
      expect(entry.fromSchemaVersion).toBe(manifest.fromSchemaVersion)
      expect(entry.toSchemaVersion).toBe(manifest.toSchemaVersion)
      expect(entry.breaking).toBe(manifest.breaking)
      expect(entry.checksums).toEqual(manifest.checksums)
      for (const dialect of dialects) {
        const relative = manifest.files[dialect]
        expect(relative).toBe(`${dialect}/upgrade.sql`)
        const sql = await readFile(join(directory, relative!), 'utf8')
        expect(manifest.checksums[dialect]).toBe(checksum(sql))
        expect(splitSqlStatements(sql).length).toBeGreaterThan(0)
      }
      expectedVersion += 1
    }

    expect(index.schemaVersion).toBe(expectedVersion)
    expect(index.latestVersion).toBe(index.versions.at(-1)?.id ?? null)
    const latest = await readJson<LatestManifest>(join(latestRoot, 'manifest.json'))
    expect(latest.schemaVersion).toBe(index.schemaVersion)
    expect(latest.versionId).toBe(index.latestVersion)
  })
})
