/**
 * Database facade and unit-of-work/transaction management.
 *
 * A process owns one ORM. Each request/task gets a forked EntityManager; nested
 * transactions join the outer transaction (REQUIRED) and can mark it rollback-only.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { Service } from 'cordis'
import type { Context } from 'cordis'
import type { ExecutionContext, Principal, RequestContext, VerifiedDataScope } from '@comlino/base'
import { AuthorizationError } from '@comlino/base'
import type { EntityClass } from '@mikro-orm/core'
import type { Orm, AppEntityManager } from './driver.js'
import { BoundaryRepository, type BoundaryRepositoryScope } from './repository.js'
import { DataRepository, type DataRepositoryOptions } from './data-repository.js'
import { entityScopeOf } from './entity-scope.js'

interface UnitOfWork {
  em: AppEntityManager
  depth: number
  rollback: boolean
}

/** Control object for joining/marking a transaction rollback. */
export interface TransactionControl {
  /** Request rollback of the outer transaction even if the caller catches. */
  markRollback(): void
  readonly depth: number
}

/**
 * Database facade. The ORM is process-wide; every request/task gets a forked
 * EntityManager. Transactions are REQUIRED by default: nested calls join the
 * outer transaction and can mark it rollback-only.
 */
export class DatabaseService extends Service {
  static provide = 'database'
  private readonly storage = new AsyncLocalStorage<UnitOfWork>()
  private readonly orm: Orm
  private systemAccessListener?: (event: SystemAccessEvent) => void | Promise<void>

  constructor(ctx: Context, orm: Orm) {
    super(ctx, 'database')
    this.orm = orm
  }

  /** Register an audit sink for explicit system-scope access. */
  setSystemAccessListener(listener: ((event: SystemAccessEvent) => void | Promise<void>) | undefined): void {
    this.systemAccessListener = listener
  }

  /**
   * @deprecated Accessing the raw EntityManager bypasses scope enforcement.
   * Use boundaryRepository/systemRepository/DataRepository instead.
   */
  get raw(): Orm {
    return this.orm
  }

  /** Whether an entity class is registered in this ORM. */
  hasEntity(entity: EntityClass<object>): boolean {
    return this.orm.getMetadata().has(entity)
  }

  /** Current unit of work, or a fresh fork when outside a managed scope. */
  em(): AppEntityManager {
    return this.storage.getStore()?.em ?? this.orm.em.fork()
  }

  /**
   * Create a boundary-enforcing repository for system/application services.
   *
   * Business services receive this object instead of the EntityManager. Every
   * query is ANDed with the configured application/tenant/workspace/project
   * boundary. Request-level authorization-aware access stays in BaseRepository.
   */
  boundaryRepository<T extends object>(entity: EntityClass<T>, scope: BoundaryRepositoryScope): BoundaryRepository<T> {
    return new BoundaryRepository(this, entity, scope)
  }

  /**
   * Request-level repository for a scoped (tenant/workspace/project) entity.
   * Conditions are derived from entity inheritance and the verified data scope.
   */
  repository<T extends object>(
    entity: EntityClass<T>,
    dataScope: VerifiedDataScope,
    options: DataRepositoryOptions<T>
  ): DataRepository<T> {
    if (entityScopeOf(entity).level === 'global') {
      throw new AuthorizationError(undefined, { reason: 'global entity requires globalRepository' })
    }
    return new DataRepository(this, entity, { kind: 'scoped', scope: dataScope }, options)
  }

  /** Repository for a global entity; no data-domain conditions are added. */
  globalRepository<T extends object>(
    entity: EntityClass<T>,
    options: DataRepositoryOptions<T>
  ): DataRepository<T> {
    if (entityScopeOf(entity).level !== 'global') {
      throw new AuthorizationError(undefined, { reason: 'scoped entity requires verified data scope' })
    }
    return new DataRepository(this, entity, { kind: 'global' }, options)
  }

  /**
   * Explicit system bypass for background jobs or audited operations. The reason
   * is required; request handlers must use {@link repository} instead.
   */
  async runAsSystem<T>(
    input: { reason: string; actor: Principal },
    fn: (system: SystemScope) => Promise<T>
  ): Promise<T> {
    if (!input.reason || input.reason.trim() === '') {
      throw new Error('runAsSystem requires a non-empty reason')
    }
    const reason = input.reason
    await this.systemAccessListener?.({ reason, actor: input.actor })
    const system: SystemScope = {
      reason,
      repository: (entity, options) =>
        new DataRepository(this, entity, { kind: 'system', reason }, options)
    }
    return this.withEntityManager(() => fn(system))
  }

  get inTransaction(): boolean {
    return (this.storage.getStore()?.depth ?? 0) > 0
  }

  get hasUnitOfWork(): boolean {
    return this.storage.getStore() !== undefined
  }

  /** Run a unit of work with a fresh EntityManager (no long transactions). */
  async withEntityManager<T>(fn: (em: AppEntityManager) => Promise<T>): Promise<T> {
    const existing = this.storage.getStore()
    if (existing) return fn(existing.em)
    const em = this.orm.em.fork()
    try {
      return await this.storage.run({ em, depth: 0, rollback: false }, () => fn(em))
    } finally {
      await em.clear()
    }
  }

  /**
   * Transaction boundary. Nested calls join the outer transaction; no
   * REQUIRES_NEW default. External network calls must not run inside.
   */
  async transaction<T>(
    _context: RequestContext | ExecutionContext,
    fn: (em: AppEntityManager, control: TransactionControl) => Promise<T>
  ): Promise<T> {
    const existing = this.storage.getStore()
    if (existing && existing.depth > 0) {
      const depth = existing.depth
      return fn(existing.em, {
        depth,
        markRollback: () => {
          existing.rollback = true
        }
      })
    }
    const em = this.orm.em.fork()
    const state: UnitOfWork = { em, depth: 0, rollback: false }
    try {
      return await this.storage.run(state, async () => {
        return em.transactional(async (tx) => {
          state.em = tx
          state.depth = 1
          const control: TransactionControl = {
            depth: 1,
            markRollback: () => {
              state.rollback = true
            }
          }
          const result = await fn(tx, control)
          if (state.rollback) throw new Error('Transaction marked rollback-only')
          return result
        })
      })
    } finally {
      try { await em.clear() } catch { /* ignore */ }
    }
  }

  /** Execute a callback with an explicit context; used by jobs and tests. */
  async runInUnitOfWork<T>(fn: () => Promise<T>): Promise<T> {
    return this.withEntityManager(() => fn())
  }

  async flush(em: AppEntityManager = this.em()): Promise<void> {
    await em.flush()
  }

  /** Test/dev schema helpers; production schema changes go through migrations. */
  async createSchema(): Promise<void> {
    await this.orm.schema.create()
  }

  async updateSchema(): Promise<void> {
    await this.orm.schema.update()
  }

  async dropSchema(): Promise<void> {
    await this.orm.schema.drop()
  }

  async schemaSql(): Promise<string> {
    return this.orm.schema.getCreateSchemaSQL()
  }

  async checkConnection(): Promise<boolean> {
    try {
      await this.orm.em.getConnection().execute('select 1')
      return true
    } catch {
      return false
    }
  }

  async close(): Promise<void> {
    if (await this.orm.isConnected()) await this.orm.close(true)
  }
}

export type { Orm, AppEntityManager }

/** Event emitted whenever explicit system-scope access is opened. */
export interface SystemAccessEvent {
  reason: string
  actor: Principal
}

/** System execution handle passed to DatabaseService.runAsSystem callbacks. */
export interface SystemScope {
  readonly reason: string
  repository<T extends object>(entity: EntityClass<T>, options: DataRepositoryOptions<T>): DataRepository<T>
}
