import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { loadApplicationConfig, type AppProfile } from '@comlino/core/config'
import { createOrm, DatabaseService, MigrationCatalog, MigrationRunner, splitSqlStatements, type EntityClassLike } from '@comlino/core/database'
import { adminRealmEntities } from '@comlino/admin'
import { portalRealmEntities } from '@comlino/portal'
import { consoleEntities } from '@comlino/console'
import { ExtensionMigrationCoordinator } from '@comlino/extensions'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write,TEST_DRIVERS } from '../shared/command-context.js'
import { requireSlug } from '../scaffold/name.js'
import { installerFor } from '../extensions/installer.js'

const DB_DIALECTS = TEST_DRIVERS

async function loadCliConfig(root: string, profile: string) {
  for (const app of ['portal', 'admin']) {
    const appRoot = join(root, 'apps', app)
    if (existsSync(join(appRoot, 'config'))) {
      const config = await loadApplicationConfig({ root: appRoot, profile: profile as AppProfile })
      return { config, appRoot, app }
    }
  }
  throw new CliError('No application config found under apps/admin or apps/portal', 2)
}

/** Show configured driver and extension migration status. */
export async function dbStatus(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const entities = [...new Set([...consoleEntities('admin', adminRealmEntities), ...consoleEntities('portal', portalRealmEntities)])]
  const orm = await createOrm({ database: config.database, entities: entities as EntityClassLike[] })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  try {
    const installer = await installerFor(root, context.profile)
    const artifacts = await installer.list()
    const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
    const status = artifacts.length ? await coordinator.status(artifacts) : []
    await emit(context, { driver: config.database.driver, migrations: status }, JSON.stringify({ driver: config.database.driver, migrations: status }, null, 2))
  } finally {
    await db.close()
  }
}

/** List installed artifacts and declared migration directories. */
export async function dbPlan(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const installer = await installerFor(root, context.profile)
  const artifacts = await installer.list()
  const plan = artifacts.map((artifact) => ({
    id: artifact.id,
    version: artifact.version,
    migrations: artifact.manifest.persistence?.migrations ?? null
  }))
  await emit(context, { driver: config.database.driver, plan }, JSON.stringify({ driver: config.database.driver, plan }, null, 2))
}

/** Apply the framework baseline once, then run extension migrations. */
export async function dbMigrate(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config, appRoot } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const entities = [...new Set([...consoleEntities('admin', adminRealmEntities), ...consoleEntities('portal', portalRealmEntities)])]
  const orm = await createOrm({ database: config.database, entities: entities as EntityClassLike[] })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  try {
    const installer = await installerFor(root, context.profile)
    const artifacts = await installer.list()
    const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
    const runner = new MigrationRunner(db, new MigrationCatalog(), config.database)
    await runner.ensureTable()
    const baseline = await hasFrameworkBaseline(db, config.database.driver)
    let baselineKind: 'existing' | 'adopted' | 'applied' = 'existing'
    if (!baseline) {
      baselineKind = (await hasFrameworkTables(db)) ? 'adopted' : 'applied'
      if (baselineKind === 'applied') await db.createSchema()
      await recordFrameworkBaseline(db, config.database.driver)
    }
    const result = await coordinator.run(artifacts)
    await emit(context, { app: appRoot, baseline: baselineKind, ...result }, `Baseline ${baselineKind}; applied ${result.applied}, skipped ${result.skipped}, failed ${result.failed}`)
    if (result.failed > 0) process.exitCode = 5
  } finally {
    await db.close()
  }
}

/** Check the framework baseline record in the shared migration table. */
async function hasFrameworkBaseline(db: DatabaseService, dialect: string): Promise<boolean> {
  const rows = (await db.raw.em.getConnection().execute(
    'select extension_id from cm_extension_migration where extension_id = ? and migration_id = ? and dialect = ?',
    ['comlino.framework', '001_console_schema', dialect]
  )) as Array<Record<string, unknown>>
  return rows.length > 0
}

/** Detect a pre-baseline schema so an existing database is adopted, not recreated. */
async function hasFrameworkTables(db: DatabaseService): Promise<boolean> {
  try {
    await db.raw.em.getConnection().execute('select 1 from cm_setting where 1 = 0')
    return true
  } catch {
    return false
  }
}

/** Record the framework schema baseline after createSchema or adoption. */
async function recordFrameworkBaseline(db: DatabaseService, dialect: string): Promise<void> {
  const checksum = `sha256:${Buffer.from(`framework:${dialect}:baseline`).toString('hex')}`
  await db.raw.em.getConnection().execute(
    'insert into cm_extension_migration (extension_id, migration_id, dialect, checksum, status, applied_at) values (?, ?, ?, ?, ?, ?)',
    ['comlino.framework', '001_console_schema', dialect, checksum, 'APPLIED', new Date()]
  )
}

/** Generate a dialect migration draft from the current ORM schema diff. */
export async function dbGenerate(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const dialect = assertOneOf(context.dialect as string | undefined, DB_DIALECTS, 'dialect', config.database.driver)
  if (dialect !== config.database.driver) {
    throw new CliError(`db generate uses the configured ${config.database.driver} connection; --dialect must match it`, 2)
  }
  const entities = [...new Set([...consoleEntities('admin', adminRealmEntities), ...consoleEntities('portal', portalRealmEntities)])]
  const orm = await createOrm({ database: config.database, entities: entities as EntityClassLike[] })
  try {
    const sql = await orm.schema.getUpdateSchemaSQL({ dropTables: false })
    const directory = resolve(context.cwd, (context.extension as string | undefined) ?? '.', 'migrations', dialect)
    await mkdir(directory, { recursive: true })
    const name = `${Date.now()}_${requireSlug(String(context.name ?? ''), 'migration name')}`
    const path = join(directory, `${name}.sql`)
    await write(path, `-- Migration: ${context.name}
-- Generated from the current ORM schema diff; review before applying.

${sql.trim()}
`)
    await emit(context, { created: path, dialect }, `Created ${path}`)
  } finally {
    await orm.close(true)
  }
}

/** Execute application seed SQL files from database/seed/<dialect>. */
export async function dbSeed(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config, appRoot } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const dialect = config.database.driver
  const candidates = [join(root, 'database', 'seed', dialect), join(appRoot, 'database', 'seed', dialect)]
  const files: string[] = []
  for (const directory of candidates) {
    if (!existsSync(directory)) continue
    for (const entry of await readdir(directory)) {
      if (entry.endsWith('.sql')) files.push(join(directory, entry))
    }
  }
  files.sort()
  if (files.length === 0) {
    await emit(context, { seeded: 0 }, 'No seed SQL files found under database/seed/<dialect>')
    return
  }
  const entities = [...new Set([...consoleEntities('admin', adminRealmEntities), ...consoleEntities('portal', portalRealmEntities)])]
  const orm = await createOrm({ database: config.database, entities: entities as EntityClassLike[] })
  try {
    const connection = orm.em.getConnection()
    for (const file of files) {
      for (const statement of splitSqlStatements(await readFile(file, 'utf8'))) {
        if (statement.trim()) await connection.execute(statement)
      }
    }
    await emit(context, { seeded: files.length, files }, `Executed ${files.length} seed file(s)`)
  } finally {
    await orm.close(true)
  }
}
