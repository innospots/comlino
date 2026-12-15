/**
 * Data-domain aware repository.
 *
 * Conditions come exclusively from the entity's inherited scope level and the
 * verified data scope supplied by the request handler. Global entities never
 * receive tenant conditions; scoped entities always do (or fail closed).
 */
import type { EntityClass, FilterQuery, Loaded, QueryOrderMap, RequiredEntityData } from '@mikro-orm/core'
import { OptimisticLockError, UniqueConstraintViolationException } from '@mikro-orm/core'
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ResourceCodes,
  isVerifiedDataScope,
  type PageQuery,
  type PageResult,
  type VerifiedDataScope
} from '@comlino/base'
import type { AppEntityManager } from './driver.js'
import type { DatabaseService } from './service.js'
import { entityScopeOf, type EntityScopeMetadata } from './entity-scope.js'

/** Options for a request/global/system data repository. */
export interface DataRepositoryOptions<T extends object> {
  idField: string
  updatableFields?: ReadonlyArray<string>
  creatableFields?: ReadonlyArray<string>
  allowedSorts?: ReadonlyArray<string>
  softDeleteField?: string
  versionField?: string
  /** Application boundary when the entity carries applicationId. */
  applicationId?: string
  /** Actor written to createdBy/updatedBy when present. */
  actorId?: string
}

/** Access mode: scoped request, global table, or explicit system bypass. */
export type DataRepositoryAccess =
  | { kind: 'scoped'; scope: VerifiedDataScope }
  | { kind: 'global' }
  | { kind: 'system'; reason: string }

export interface DataFindOptions<T extends object> {
  limit?: number
  offset?: number
  orderBy?: QueryOrderMap<T>
}

const LEVEL_DEPTH = { tenant: 1, workspace: 2, project: 3 } as const
const SCOPE_FIELD_NAMES = ['tenantId', 'workspaceId', 'projectId'] as const
const PROTECTED_FIELDS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
  'deletedAt',
  'version',
  'tenantId',
  'workspaceId',
  'projectId',
  'applicationId',
  'ownerType',
  'ownerId'
])

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof UniqueConstraintViolationException) return true
  const message = (error as Error)?.message ?? ''
  return /unique constraint|duplicate entry|SQLITE_CONSTRAINT/i.test(message)
}

/** EntityManager generic erases concrete entity props; use a structural boundary. */
type OrmEntity = EntityClass<object>
type OrmWhere = FilterQuery<object>
function ormEntity<T extends object>(entity: EntityClass<T>): OrmEntity {
  return entity as unknown as OrmEntity
}
function ormWhere<T extends object>(where: FilterQuery<T>): OrmWhere {
  return where as unknown as OrmWhere
}
function loaded<T extends object>(value: object): Loaded<T> {
  return value as unknown as Loaded<T>
}

export class DataRepository<T extends object> {
  private readonly metadata: EntityScopeMetadata
  private readonly props: ReadonlySet<string>
  private readonly updatableFields: ReadonlySet<string>
  private readonly creatableFields: ReadonlySet<string> | undefined
  private readonly allowedSorts: ReadonlySet<string> | undefined
  private readonly softDeleteField: string | undefined
  private readonly versionField: string | undefined

  constructor(
    private readonly db: DatabaseService,
    private readonly entity: EntityClass<T>,
    private readonly access: DataRepositoryAccess,
    private readonly options: DataRepositoryOptions<T>
  ) {
    this.metadata = entityScopeOf(entity)
    const table = db.raw.getMetadata().get(entity)
    const propNames = table.props.map((property) => property.name)
    this.props = new Set(propNames)
    if (!this.props.has(options.idField)) {
      throw new Error(`Entity ${entity.name} has no primary-key property "${options.idField}"`)
    }
    this.assertAccess()
    this.updatableFields = new Set(options.updatableFields ?? [])
    this.creatableFields = options.creatableFields ? new Set(options.creatableFields) : undefined
    this.allowedSorts = options.allowedSorts ? new Set(options.allowedSorts) : undefined
    this.softDeleteField =
      options.softDeleteField === undefined ? (this.props.has('deletedAt') ? 'deletedAt' : undefined) : options.softDeleteField
    this.versionField =
      options.versionField === undefined ? (this.props.has('version') ? 'version' : undefined) : options.versionField
  }

  /** Scope metadata resolved for this repository. */
  get scopeMetadata(): EntityScopeMetadata {
    return this.metadata
  }

  private assertAccess(): void {
    if (this.access.kind === 'system') return
    if (this.metadata.level === 'global') {
      if (this.access.kind !== 'global') {
        throw new AuthorizationError(undefined, { reason: 'global entity requires globalRepository' })
      }
      return
    }
    if (this.access.kind !== 'scoped') {
      throw new AuthorizationError(undefined, { reason: 'scoped entity requires verified data scope' })
    }
    if (!isVerifiedDataScope(this.access.scope)) {
      throw new AuthorizationError(undefined, { reason: 'verified data scope required' })
    }
    if (LEVEL_DEPTH[this.access.scope.level] < LEVEL_DEPTH[this.metadata.level]) {
      throw new AuthorizationError(undefined, {
        reason: `${this.metadata.level} data scope required`
      })
    }
    for (const name of SCOPE_FIELD_NAMES) {
      const field = this.metadata.fields[name]
      if (!field) continue
      const value = this.access.scope[name]
      if (!value) throw new AuthorizationError(undefined, { reason: `${name} data scope required` })
      if (!this.props.has(field)) {
        throw new Error(`ENTITY_SCOPE_MISMATCH: entity ${this.entity.name} has no property "${field}"`)
      }
    }
  }

  private boundary(): FilterQuery<T> {
    if (this.access.kind === 'system') return {} as FilterQuery<T>
    const filter: Record<string, unknown> = {}
    const appField = this.metadata.fields.applicationId
    if (appField && this.options.applicationId !== undefined) filter[appField] = this.options.applicationId
    if (this.access.kind === 'scoped') {
      for (const name of SCOPE_FIELD_NAMES) {
        const field = this.metadata.fields[name]
        if (!field) continue
        filter[field] = this.access.scope[name]
      }
    }
    return filter as FilterQuery<T>
  }

  private mandatory(where?: FilterQuery<T>): FilterQuery<T> {
    const clauses: FilterQuery<T>[] = [this.boundary()]
    const softDeleteField = this.softDeleteField
    if (softDeleteField && !(where && softDeleteField in (where as Record<string, unknown>))) {
      clauses.push({ [softDeleteField]: null } as FilterQuery<T>)
    }
    if (where && Object.keys(where as object).length > 0) clauses.push(where)
    return { $and: clauses } as FilterQuery<T>
  }

  async findById(id: string, options: { includeDeleted?: boolean } = {}): Promise<Loaded<T>> {
    const clauses: FilterQuery<T>[] = [this.boundary(), { [this.options.idField]: id } as FilterQuery<T>]
    if (this.softDeleteField && !options.includeDeleted) {
      clauses.push({ [this.softDeleteField]: null } as FilterQuery<T>)
    }
    const result = await this.uow((em) =>
      em.findOne(ormEntity(this.entity), ormWhere({ $and: clauses } as FilterQuery<T>))
    )
    if (!result) throw new NotFoundError()
    return loaded<T>(result)
  }

  async findOne(where: FilterQuery<T> = {}): Promise<Loaded<T> | null> {
    const result = await this.uow((em) =>
      em.findOne(ormEntity(this.entity), ormWhere(this.mandatory(where)))
    )
    return result ? loaded<T>(result) : null
  }

  async find(where: FilterQuery<T> = {}, options: DataFindOptions<T> = {}): Promise<Loaded<T>[]> {
    this.assertSortFields(Object.keys((options.orderBy ?? {}) as Record<string, unknown>))
    const rows = await this.uow((em) =>
      em.find(ormEntity(this.entity), ormWhere(this.mandatory(where)), {
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
        ...(options.offset !== undefined ? { offset: options.offset } : {}),
        ...(options.orderBy !== undefined ? { orderBy: options.orderBy } : {})
      } as unknown as Parameters<typeof em.find>[2])
    )
    return rows.map((row) => loaded<T>(row))
  }

  async page(query: PageQuery, where: FilterQuery<T> = {}): Promise<PageResult<Loaded<T>>> {
    const orderBy = Object.fromEntries(
      query.sort?.map((sort) => [sort.field, sort.direction]) ?? []
    ) as Record<string, 'asc' | 'desc'>
    this.assertSortFields(Object.keys(orderBy))
    const [rows, total] = await this.uow(async (em) => {
      const [items, count] = await em.findAndCount(ormEntity(this.entity), ormWhere(this.mandatory(where)), {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        orderBy
      } as unknown as Parameters<typeof em.findAndCount>[2])
      return [items.map((row) => loaded<T>(row)), count] as const
    })
    return { items: rows, total, page: query.page, pageSize: query.pageSize }
  }

  async count(where: FilterQuery<T> = {}): Promise<number> {
    return this.uow((em) => em.count(ormEntity(this.entity), ormWhere(this.mandatory(where))))
  }

  async exists(id: string): Promise<boolean> {
    return (
      (await this.uow((em) =>
        em.count(
          ormEntity(this.entity),
          ormWhere(this.mandatory({ [this.options.idField]: id } as FilterQuery<T>))
        )
      )) > 0
    )
  }

  async create(data: Record<string, unknown>): Promise<Loaded<T>> {
    const payload = this.prepareCreate(data)
    try {
      return await this.uow(async (em) => {
        const entity = em.create(ormEntity(this.entity), payload as unknown as Parameters<typeof em.create>[1])
        em.persist(entity)
        await em.flush()
        return loaded<T>(entity)
      })
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictError(ResourceCodes.CONFLICT, {}, { cause: error as Error })
      throw error
    }
  }

  async update(
    id: string,
    data: Record<string, unknown>,
    options: { expectedVersion?: number } = {}
  ): Promise<Loaded<T>> {
    if (this.updatableFields.size === 0) throw new Error('Repository update fields are not configured')
    const patch: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data)) {
      if (PROTECTED_FIELDS.has(key) || key === this.options.idField) {
        throw new ConflictError(undefined, { field: key, reason: 'protected field' })
      }
      if (!this.updatableFields.has(key) && !this.updatableFields.has('*')) {
        throw new ConflictError(undefined, { field: key, reason: 'field not updatable' })
      }
      patch[key] = value
    }
    if (Object.keys(patch).length === 0) return this.findById(id)
    try {
      return await this.uow(async (em) => {
        const row = await em.findOne(
          ormEntity(this.entity),
          ormWhere({ ...this.mandatory(), [this.options.idField]: id } as FilterQuery<T>)
        )
        if (!row) throw new NotFoundError()
        const entity = loaded<T>(row)
        if (options.expectedVersion !== undefined) {
          if (!this.versionField) {
            throw new Error('expectedVersion was supplied but this repository has no version field')
          }
          const current = (entity as Record<string, unknown>)[this.versionField]
          if (current !== options.expectedVersion) throw new ConflictError(ResourceCodes.VERSION_CONFLICT)
        }
        Object.assign(entity, patch, {
          ...(this.options.actorId ? { updatedBy: this.options.actorId } : {}),
          updatedAt: new Date()
        })
        await em.flush()
        return entity
      })
    } catch (error) {
      if (error instanceof OptimisticLockError) {
        throw new ConflictError(ResourceCodes.VERSION_CONFLICT, {}, { cause: error })
      }
      if (isUniqueViolation(error)) throw new ConflictError(ResourceCodes.CONFLICT, {}, { cause: error as Error })
      throw error
    }
  }

  async delete(id: string): Promise<boolean> {
    return this.uow(async (em) => {
      const row = await em.findOne(
        ormEntity(this.entity),
        ormWhere({ ...this.mandatory(), [this.options.idField]: id } as FilterQuery<T>)
      )
      if (!row) return false
      const entity = loaded<T>(row)
      if (this.softDeleteField) {
        ;(entity as Record<string, unknown>)[this.softDeleteField] = new Date()
        if (this.options.actorId) (entity as Record<string, unknown>).updatedBy = this.options.actorId
        await em.flush()
      } else {
        em.remove(entity)
        await em.flush()
      }
      return true
    })
  }

  private prepareCreate(data: Record<string, unknown>): Record<string, unknown> {
    const payload: Record<string, unknown> = {}
    const scopeFieldNames = new Set(Object.values(this.metadata.fields).filter((f): f is string => !!f))
    for (const [key, value] of Object.entries(data)) {
      if (PROTECTED_FIELDS.has(key) || key === this.options.idField) {
        if (scopeFieldNames.has(key) && value !== undefined) {
          throw new ConflictError(undefined, { field: key, reason: 'scope field is server-assigned' })
        }
        continue
      }
      if (this.creatableFields && !this.creatableFields.has(key) && !this.creatableFields.has('*')) {
        throw new ConflictError(undefined, { field: key, reason: 'field not creatable' })
      }
      payload[key] = value
    }
    if (this.access.kind === 'scoped') {
      for (const name of SCOPE_FIELD_NAMES) {
        const field = this.metadata.fields[name]
        const value = this.access.scope[name]
        if (field && value !== undefined) payload[field] = value
      }
    }
    const appField = this.metadata.fields.applicationId
    if (appField && this.options.applicationId !== undefined) payload[appField] = this.options.applicationId
    if (this.options.actorId && this.props.has('createdBy')) payload.createdBy = this.options.actorId
    if (this.options.actorId && this.props.has('updatedBy')) payload.updatedBy = this.options.actorId
    return payload
  }

  private assertSortFields(fields: ReadonlyArray<string>): void {
    if (!this.allowedSorts) return
    for (const field of fields) {
      if (!this.allowedSorts.has(field)) {
        throw new ConflictError(undefined, { field: `sort:${field}`, reason: 'sort field not allowed' })
      }
    }
  }

  private async uow<R>(fn: (em: AppEntityManager) => Promise<R>): Promise<R> {
    if (this.db.hasUnitOfWork) return fn(this.db.em())
    return this.db.withEntityManager(fn)
  }
}
