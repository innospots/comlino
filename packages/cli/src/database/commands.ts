import { existsSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { loadApplicationConfig, type AppProfile } from '@comlino/core/config'
import { createOrm,DatabaseService, type EntityClassLike } from '@comlino/core/database'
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
  const orm = await createOrm({ database: config.database, entities: [] })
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

/** Create the current schema and run extension migrations. */
export async function dbMigrate(context: CommandContext): Promise<void> {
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
    await db.createSchema()
    const result = await coordinator.run(artifacts)
    await emit(context, result, `Applied ${result.applied}, skipped ${result.skipped}, failed ${result.failed}`)
    if (result.failed > 0) process.exitCode = 5
  } finally {
    await db.close()
  }
}

/** Create a new dialect migration placeholder. */
export async function dbGenerate(context: CommandContext): Promise<void> {
  const dialect = assertOneOf(context.dialect as string | undefined, DB_DIALECTS, 'dialect', 'sqlite')
  const directory = resolve(context.cwd, (context.extension as string | undefined) ?? '.', 'migrations', dialect)
  await mkdir(directory, { recursive: true })
  const name = `${Date.now()}_${requireSlug(String(context.name ?? ''), 'migration name')}`
  await write(join(directory, `${name}.sql`), `-- Migration: ${context.name}\n-- Review and keep the logical id identical across dialects.\n`)
  await emit(context, { created: join(directory, `${name}.sql`) }, `Created ${join(directory, `${name}.sql`)}`)
}

/** Seed command placeholder; projects provide their own seed script. */
export async function dbSeed(context: CommandContext): Promise<void> {
  await emit(context, { seeded: false, message: 'No seed script generated.' })
}
