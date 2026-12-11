/**
 * MikroORM driver factory and dialect helpers for SQLite, MySQL and PostgreSQL.
 *
 * One ORM instance exists per process/database identity; request/task units use
 * forked EntityManagers sharing the pool but not the identity map.
 */
import type { EntityClass, EntityManager, MikroORM as CoreMikroORM } from '@mikro-orm/core'
import { MikroORM as SqliteORM } from '@mikro-orm/sqlite'
import { MikroORM as MySqlORM } from '@mikro-orm/mysql'
import { MikroORM as PostgreSqlORM } from '@mikro-orm/postgresql'
import type { DatabaseConfig } from '../config/index.js'
import { assertEntityIdPrefixes } from '../id/index.js'
import { assertPowerOfTwoLengths, type LengthMetadata } from './length.js'

/** Process-wide MikroORM instance type. */
export type Orm = CoreMikroORM<any, EntityManager<any>>
/** Entity class accepted by the ORM factory. */
export type EntityClassLike = EntityClass<any>
/** Forked EntityManager used by requests/tasks. */
export type AppEntityManager = EntityManager<any>

/** ORM factory options. */
export interface OrmOptions {
  database: DatabaseConfig
  entities: ReadonlyArray<EntityClassLike>
  /** Enable SQL logging only in explicit diagnostics. */
  debug?: boolean
  /** Use an in-memory SQLite database regardless of the config filename. */
  memory?: boolean
  /** Additional ORM options for tests/adapters. */
  overrides?: Record<string, unknown>
}

/**
 * Create the process-wide ORM. One ORM per process and database identity; the
 * request/task unit is a forked EntityManager sharing the pool but not the
 * identity map.
 */
export async function createOrm(options: OrmOptions): Promise<Orm> {
  const entities = dedupeEntities(options.entities)
  assertEntityIdPrefixes(entities)
  const debug = options.debug ?? false
  switch (options.database.driver) {
    case 'sqlite': {
      const filename = options.memory ? ':memory:' : options.database.connection.filename
      const orm = await SqliteORM.init({
        entities,
        dbName: filename,
        debug,
        allowGlobalContext: true,
        // SQLite is single-writer; one connection avoids lock storms.
        pool: { min: 1, max: 1 },
        ...options.overrides
      } as Parameters<typeof SqliteORM.init>[0])
      if (!options.memory && options.database.options.journalMode === 'WAL') {
        await orm.em.getConnection().execute('PRAGMA journal_mode = WAL')
      }
      if (!options.memory) {
        await orm.em.getConnection().execute(`PRAGMA busy_timeout = ${Math.max(0, options.database.options.busyTimeoutMs)}`)
      }
      await orm.em.getConnection().execute('PRAGMA foreign_keys = ON')
      await finalizeOrm(orm)
      return orm as unknown as Orm
    }
    case 'mysql': {
      const orm = await MySqlORM.init({
        entities,
        host: options.database.connection.host,
        port: options.database.connection.port,
        dbName: options.database.connection.database,
        user: options.database.connection.user,
        password: options.database.connection.password,
        debug,
        allowGlobalContext: true,
        pool: {
          min: 0,
          max: options.database.pool.max,
          idleTimeoutMillis: options.database.pool.idleTimeoutMs ?? 30_000,
          acquireTimeoutMillis: options.database.pool.connectTimeoutMs ?? 5_000
        },
        ...options.overrides
      } as Parameters<typeof MySqlORM.init>[0])
      await finalizeOrm(orm)
      return orm as unknown as Orm
    }
    case 'postgresql': {
      const orm = await PostgreSqlORM.init({
        entities,
        host: options.database.connection.host,
        port: options.database.connection.port,
        dbName: options.database.connection.database,
        user: options.database.connection.user,
        password: options.database.connection.password,
        debug,
        allowGlobalContext: true,
        pool: {
          min: 0,
          max: options.database.pool.max,
          idleTimeoutMillis: options.database.pool.idleTimeoutMs ?? 30_000,
          acquireTimeoutMillis: options.database.pool.connectTimeoutMs ?? 5_000
        },
        ...options.overrides
      } as Parameters<typeof PostgreSqlORM.init>[0])
      await finalizeOrm(orm)
      return orm as unknown as Orm
    }
  }
}

async function finalizeOrm(orm: any): Promise<void> {
  try {
    assertPowerOfTwoLengths([...orm.getMetadata().getAll().values()] as ReadonlyArray<LengthMetadata>)
  } catch (error) {
    await orm.close(true).catch(() => undefined)
    throw error
  }
}

function dedupeEntities(entities: ReadonlyArray<EntityClassLike>): EntityClassLike[] {
  const seen = new Map<string, EntityClassLike>()
  const result: EntityClassLike[] = []
  for (const entity of entities) {
    if (typeof entity !== 'function') throw new Error('ORM entities must be classes')
    const name = entity.name
    const existing = seen.get(name)
    if (existing === entity) continue
    if (existing) {
      throw new Error(
        `Duplicate entity class name "${name}" from different modules; ` +
          'give the classes distinct names so MikroORM metadata cannot silently drop one'
      )
    }
    seen.set(name, entity)
    result.push(entity)
  }
  return result
}

/** Dialect helpers used by migrations and diagnostics. */
export function dialectOf(database: DatabaseConfig): 'sqlite' | 'mysql' | 'postgresql' {
  return database.driver
}

/** Quote a safe SQL identifier for the selected dialect. */
export function quoteIdentifier(dialect: 'sqlite' | 'mysql' | 'postgresql', identifier: string): string {
  const safe = identifier.replace(/[^A-Za-z0-9_]/g, '')
  if (!safe || safe !== identifier) throw new Error('Unsafe SQL identifier')
  return dialect === 'mysql' ? `\`${safe}\`` : `"${safe}"`
}
