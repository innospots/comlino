/**
 * Dialect-aware SQL migration catalog and runner.
 *
 * Logical migration ids are shared across dialects; files are checksum-immutable.
 * A failed MySQL DDL statement is marked DIRTY instead of being blindly retried.
 */
import { createHash } from 'node:crypto'
import { mkdir, open, readdir, readFile, unlink } from 'node:fs/promises'
import { hostname } from 'node:os'
import { basename, dirname, join } from 'node:path'
import type { DatabaseService } from './service.js'
import type { DatabaseConfig } from '../config/index.js'

/** SQL dialect used by migration directories and records. */
export type SqlDialect = 'sqlite' | 'mysql' | 'postgresql'

/** A directory containing per-dialect migration subdirectories. */
export interface MigrationSource {
  extensionId: string
  /** Directory containing dialect subdirectories. */
  directory: string
  namespace?: string
}

/** A discovered logical migration with checksum and SQL text. */
export interface MigrationFile {
  extensionId: string
  /** Logical id shared across dialects (filename without extension). */
  id: string
  dialect: SqlDialect
  path: string
  checksum: string
  sql: string
}

/** Persisted migration state for one extension/logical id/dialect. */
export interface MigrationRecord {
  extensionId: string
  migrationId: string
  dialect: SqlDialect
  checksum: string
  status: 'APPLIED' | 'FAILED' | 'DIRTY'
  appliedAt?: Date
  error?: string
}

/** Migration failure with extension/id and DIRTY information. */
export class MigrationError extends Error {
  constructor(
    message: string,
    readonly extensionId?: string,
    readonly migrationId?: string,
    readonly dirty = false
  ) {
    super(message)
    this.name = 'MigrationError'
  }
}

/**
 * Collects per-dialect SQL files. Logical migration ids are shared across
 * dialects; SQL text may differ. Historical files are immutable (checksums).
 */
export class MigrationCatalog {
  private readonly sources: MigrationSource[] = []

  add(source: MigrationSource): void {
    if (!source.extensionId) throw new Error('Migration source requires extensionId')
    if (!source.directory) throw new Error('Migration source requires directory')
    if (this.sources.some((entry) => entry.extensionId === source.extensionId)) {
      throw new Error(`Duplicate migration namespace for ${source.extensionId}`)
    }
    this.sources.push(source)
  }

  get sourcesList(): ReadonlyArray<MigrationSource> {
    return this.sources
  }

  async scan(dialect: SqlDialect): Promise<MigrationFile[]> {
    const files: MigrationFile[] = []
    const seen = new Set<string>()
    for (const source of this.sources) {
      const directory = join(source.directory, dialect)
      let names: string[]
      try {
        names = await readdir(directory)
      } catch {
        // A dialect directory is optional for extensions that declare a subset.
        continue
      }
      for (const name of names.filter((entry) => entry.endsWith('.sql')).sort()) {
        const id = basename(name, '.sql')
        const key = `${source.extensionId}:${id}:${dialect}`
        if (seen.has(key)) throw new MigrationError(`Duplicate migration ${source.extensionId}:${id}`, source.extensionId, id)
        seen.add(key)
        const path = join(directory, name)
        const sql = await readFile(path, 'utf8')
        files.push({
          extensionId: source.extensionId,
          id,
          dialect,
          path,
          checksum: `sha256:${createHash('sha256').update(sql).digest('hex')}`,
          sql
        })
      }
    }
    // Stable order: extension id then logical id. Dependency order is supplied
    // by the caller via the extension resolver.
    return files.sort((a, b) => a.extensionId.localeCompare(b.extensionId) || a.id.localeCompare(b.id))
  }
}

/** Split SQL into statements while respecting quoted strings and comments. */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = []
  let current = ''
  let quote: "'" | '"' | '`' | undefined
  let dollarTag: string | undefined
  let lineComment = false
  let blockComment = false
  for (let index = 0; index < sql.length; index++) {
    const char = sql[index]!
    const next = sql[index + 1]
    if (lineComment) {
      current += char
      if (char === '\n') lineComment = false
      continue
    }
    if (blockComment) {
      current += char
      if (char === '*' && next === '/') {
        current += '/'
        index++
        blockComment = false
      }
      continue
    }
    if (dollarTag) {
      if (sql.startsWith(dollarTag, index)) {
        current += dollarTag
        index += dollarTag.length - 1
        dollarTag = undefined
      } else {
        current += char
      }
      continue
    }
    if (quote) {
      current += char
      if (char === quote) {
        if (next === quote) {
          current += next
          index++
        } else {
          quote = undefined
        }
      }
      continue
    }
    if (char === '-' && next === '-') {
      lineComment = true
      current += char
      continue
    }
    if (char === '/' && next === '*') {
      blockComment = true
      current += char
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      quote = char
      current += char
      continue
    }
    if (char === '$') {
      const match = /^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/.exec(sql.slice(index))
      if (match) {
        dollarTag = match[0]
        current += dollarTag
        index += dollarTag.length - 1
        continue
      }
    }
    if (char === ';') {
      const trimmed = current.trim()
      if (trimmed && !/^(--.*|\s*)$/.test(trimmed)) statements.push(trimmed)
      current = ''
      continue
    }
    current += char
  }
  const trailing = current.trim()
  if (trailing && !/^(--.*|\s*)$/.test(trailing)) statements.push(trailing)
  return statements
}

const TABLE = 'cm_extension_migration'

function createTableSql(dialect: SqlDialect): string {
  switch (dialect) {
    case 'sqlite':
      return `create table if not exists ${TABLE} (
        extension_id varchar(128) not null,
        migration_id varchar(128) not null,
        dialect varchar(16) not null,
        checksum varchar(128) not null,
        status varchar(16) not null,
        applied_at datetime,
        error text,
        primary key (extension_id, migration_id, dialect)
      )`
    case 'mysql':
      return `create table if not exists ${TABLE} (
        extension_id varchar(128) not null,
        migration_id varchar(128) not null,
        dialect varchar(16) not null,
        checksum varchar(128) not null,
        status varchar(16) not null,
        applied_at datetime(3) null,
        error text null,
        primary key (extension_id, migration_id, dialect)
      ) engine=InnoDB default charset=utf8mb4`
    case 'postgresql':
      return `create table if not exists ${TABLE} (
        extension_id varchar(128) not null,
        migration_id varchar(128) not null,
        dialect varchar(16) not null,
        checksum varchar(128) not null,
        status varchar(16) not null,
        applied_at timestamptz null,
        error text null,
        primary key (extension_id, migration_id, dialect)
      )`
  }
}

/** Options for a single migration run. */
export interface MigrationRunOptions {
  dialect: SqlDialect
  /** Optional dependency-ordered extension ids. */
  order?: ReadonlyArray<string>
  /** Continue after failures? Default false (fail closed). */
  continueOnError?: boolean
  /** Test hook: skip database advisory locking. */
  lock?: boolean
}

/** Applied/skipped/failed migration records. */
export interface MigrationRunResult {
  applied: MigrationRecord[]
  skipped: MigrationRecord[]
  failed: MigrationRecord[]
}

/**
 * Single migration job. Production runs this outside application startup with
 * the migration owner account. Non-transactional DDL failures are marked DIRTY
 * and require manual repair, never blind retry.
 */
export class MigrationRunner {
  constructor(
    private readonly db: DatabaseService,
    private readonly catalog: MigrationCatalog,
    private readonly database: DatabaseConfig
  ) {}

  async ensureTable(): Promise<void> {
    await this.db.raw.em.getConnection().execute(createTableSql(this.database.driver))
  }

  async records(dialect: SqlDialect): Promise<MigrationRecord[]> {
    await this.ensureTable()
    const rows = (await this.db.raw.em.getConnection().execute(
      `select extension_id, migration_id, dialect, checksum, status, applied_at, error from ${TABLE} where dialect = ?`,
      [dialect]
    )) as Array<Record<string, unknown>>
    return rows.map((row) => ({
      extensionId: String(row.extension_id),
      migrationId: String(row.migration_id),
      dialect: dialect as SqlDialect,
      checksum: String(row.checksum),
      status: String(row.status) as MigrationRecord['status'],
      appliedAt: row.applied_at ? new Date(row.applied_at as string) : undefined,
      error: row.error ? String(row.error) : undefined
    }))
  }

  async run(options: MigrationRunOptions): Promise<MigrationRunResult> {
    const lockRequested = options.lock !== false
    const locked = lockRequested ? await this.acquireLock(options.dialect) : false
    if (lockRequested && !locked) throw new MigrationError('Could not acquire migration lock')
    try {
      // Acquire the lock before inspecting or creating the migration table:
      // otherwise two instances can both read an empty history and execute
      // the same logical migration.
      await this.ensureTable()
      const files = await this.catalog.scan(options.dialect)
      const ordered = orderFiles(files, options.order)
      const existing = new Map(
        (await this.records(options.dialect)).map((record) => [
          `${record.extensionId}:${record.migrationId}`,
          record
        ])
      )
      const result: MigrationRunResult = { applied: [], skipped: [], failed: [] }
      for (const file of ordered) {
        const key = `${file.extensionId}:${file.id}`
        const record = existing.get(key)
        if (record?.status === 'APPLIED') {
          if (record.checksum !== file.checksum) {
            throw new MigrationError(
              `Checksum mismatch for ${key}; historical migrations are immutable`,
              file.extensionId,
              file.id
            )
          }
          result.skipped.push(record)
          continue
        }
        if (record?.status === 'DIRTY') {
          throw new MigrationError(`Migration ${key} is DIRTY and requires manual repair`, file.extensionId, file.id, true)
        }
        try {
          await this.executeFile(file)
          await this.record(file, 'APPLIED')
          result.applied.push({
            extensionId: file.extensionId,
            migrationId: file.id,
            dialect: file.dialect,
            checksum: file.checksum,
            status: 'APPLIED',
            appliedAt: new Date()
          })
        } catch (error) {
          const message = (error as Error).message
          const dirty = options.dialect === 'mysql'
          await this.record(file, dirty ? 'DIRTY' : 'FAILED', message)
          result.failed.push({
            extensionId: file.extensionId,
            migrationId: file.id,
            dialect: file.dialect,
            checksum: file.checksum,
            status: dirty ? 'DIRTY' : 'FAILED',
            error: message
          })
          if (!options.continueOnError) {
            throw new MigrationError(
              `Migration ${key} failed: ${message}`,
              file.extensionId,
              file.id,
              dirty
            )
          }
        }
      }
      return result
    } finally {
      if (lockRequested) await this.releaseLock(options.dialect).catch(() => undefined)
    }
  }

  private async executeFile(file: MigrationFile): Promise<void> {
    const connection = this.db.raw.em.getConnection()
    const statements = splitSqlStatements(file.sql)
    if (statements.length === 0) return
    if (this.database.driver === 'sqlite') {
      // SQLite DDL is transactional; protect each logical migration.
      await connection.execute('BEGIN IMMEDIATE')
      try {
        for (const statement of statements) await connection.execute(statement)
        await connection.execute('COMMIT')
      } catch (error) {
        await connection.execute('ROLLBACK').catch(() => undefined)
        throw error
      }
      return
    }
    if (this.database.driver === 'postgresql') {
      await connection.execute('BEGIN')
      try {
        for (const statement of statements) await connection.execute(statement)
        await connection.execute('COMMIT')
      } catch (error) {
        await connection.execute('ROLLBACK').catch(() => undefined)
        throw error
      }
      return
    }
    // MySQL DDL implicitly commits; execute statement by statement.
    for (const statement of statements) await connection.execute(statement)
  }

  private async record(file: MigrationFile, status: MigrationRecord['status'], error?: string): Promise<void> {
    const connection = this.db.raw.em.getConnection()
    const existing = (await connection.execute(
      `select extension_id from ${TABLE} where extension_id = ? and migration_id = ? and dialect = ?`,
      [file.extensionId, file.id, file.dialect]
    )) as Array<Record<string, unknown>>
    if (existing.length > 0) {
      await connection.execute(
        `update ${TABLE} set checksum = ?, status = ?, applied_at = ?, error = ? where extension_id = ? and migration_id = ? and dialect = ?`,
        [file.checksum, status, new Date(), error ?? null, file.extensionId, file.id, file.dialect]
      )
    } else {
      await connection.execute(
        `insert into ${TABLE} (extension_id, migration_id, dialect, checksum, status, applied_at, error) values (?, ?, ?, ?, ?, ?, ?)`,
        [file.extensionId, file.id, file.dialect, file.checksum, status, new Date(), error ?? null]
      )
    }
  }

  private sqliteLockPath(): string | undefined {
    if (this.database.driver !== 'sqlite') return undefined
    if (this.database.connection.filename === ':memory:') return undefined
    return `${this.database.connection.filename}.migration.lock`
  }

  private async acquireLock(dialect: SqlDialect, retryStale = true): Promise<boolean> {
    const connection = this.db.raw.em.getConnection()
    try {
      if (dialect === 'sqlite') {
        const path = this.sqliteLockPath()
        if (!path) return true
        await mkdir(dirname(path), { recursive: true })
        try {
          const handle = await open(path, 'wx', 0o600)
          try {
            await handle.writeFile(`${process.pid} ${hostname()}\n`)
          } finally {
            await handle.close()
          }
          return true
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          if (!retryStale) return false
          const [pidText, host] = (await readFile(path, 'utf8').catch(() => '')).trim().split(/\s+/)
          const pid = Number(pidText)
          if (host !== hostname() || !Number.isInteger(pid) || pid < 1) return false
          try {
            process.kill(pid, 0)
            return false
          } catch (probeError) {
            if ((probeError as NodeJS.ErrnoException).code !== 'ESRCH') return false
            await unlink(path).catch(() => undefined)
            return this.acquireLock(dialect, false)
          }
        }
      }
      if (dialect === 'mysql') {
        const rows = (await connection.execute(`select get_lock('comlino_migration', 10)`)) as
          | Array<Record<string, unknown>>
          | Record<string, unknown>
        const row = Array.isArray(rows) ? rows[0] : rows
        const value = row && typeof row === 'object' ? Object.values(row)[0] : row
        return Number(value) === 1
      }
      if (dialect === 'postgresql') {
        await connection.execute(`select pg_advisory_lock(492186721)`)
      }
      return true
    } catch {
      return false
    }
  }

  private async releaseLock(dialect: SqlDialect): Promise<void> {
    const connection = this.db.raw.em.getConnection()
    if (dialect === 'sqlite') {
      const path = this.sqliteLockPath()
      if (path) await unlink(path)
      return
    }
    if (dialect === 'mysql') await connection.execute(`select release_lock('comlino_migration')`)
    if (dialect === 'postgresql') await connection.execute(`select pg_advisory_unlock(492186721)`)
  }
}

function orderFiles(files: MigrationFile[], order?: ReadonlyArray<string>): MigrationFile[] {
  if (!order || order.length === 0) return files
  const rank = new Map(order.map((id, index) => [id, index]))
  return [...files].sort((a, b) => {
    const left = rank.get(a.extensionId) ?? Number.MAX_SAFE_INTEGER
    const right = rank.get(b.extensionId) ?? Number.MAX_SAFE_INTEGER
    return left - right || a.id.localeCompare(b.id)
  })
}
