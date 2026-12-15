/**
 * Authorization-aware repositories.
 *
 * Every query ANDs the mandatory scope boundary, the branded authorization row
 * predicate and the caller filter. User filters can never OR around scope. Updates
 * use explicit field whitelists and optimistic locking when enabled.
 */
import type { EntityClass, FilterQuery, Loaded, QueryOrderMap, RequiredEntityData } from '@mikro-orm/core'
import { OptimisticLockError, UniqueConstraintViolationException } from '@mikro-orm/core'
import {
  AuthorizationError,
  CommonCodes,
  ConflictError,
  NotFoundError,
  ResourceCodes,
  ValidationError,
  isAuthorizationContext,
  type AuthorizationContext,
  type PageQuery,
  type PageResult,
  type Predicate,
  type Scope
} from '@comlino/base'
import type { AppEntityManager } from './driver.js'
import type { DatabaseService } from './service.js'
import { entityScopeOf, type EntityScopeLevel } from './entity-scope.js'

/** Derive scope columns from entity inheritance; explicit maps may only rename columns. */
function deriveScopeFields<T extends object>(entity: EntityClass<T>, explicit?: ScopeFieldMap, minimum?: EntityScopeLevel): ScopeFieldMap {
  const metadata = entityScopeOf(entity)
  if (minimum) {
    const rank = { global: 0, tenant: 1, workspace: 2, project: 3 } as const
    if (rank[metadata.level] < rank[minimum]) {
      throw new Error(
        `ENTITY_SCOPE_MISMATCH: entity ${entity.name} is ${metadata.level}-scoped and cannot use a ${minimum} repository`
      )
    }
  }
  if (metadata.level === 'global') {
    if (explicit && Object.keys(explicit).length > 0) {
      throw new Error(`ENTITY_SCOPE_MISMATCH: global entity ${entity.name} cannot declare scope columns`)
    }
    return {}
  }
  const rank = { global: 0, tenant: 1, workspace: 2, project: 3 } as const
  const ceiling = minimum ? rank[minimum] : 3
  const derived: ScopeFieldMap = {
    ...(metadata.fields.tenantId ? { tenantId: metadata.fields.tenantId } : {}),
    ...(ceiling >= 2 && metadata.fields.workspaceId ? { workspaceId: metadata.fields.workspaceId } : {}),
    ...(ceiling >= 3 && metadata.fields.projectId ? { projectId: metadata.fields.projectId } : {})
  }
  return { ...derived, ...(explicit ?? {}) }
}

/** Maps logical scope fields to entity property names. */
export interface ScopeFieldMap {
  tenantId?: string
  workspaceId?: string
  projectId?: string
}

/** Repository entity, resource and field-policy options. */
export interface RepositoryOptions<T extends object> {
  entity: EntityClass<T>
  /** Resource code authorized for every operation. */
  resource: string
  /** Business primary-key property name; required because BaseEntity has no id. */
  idField: string
  scopeFields?: ScopeFieldMap
  /** Fields accepted by update; protected fields are always rejected. */
  updatableFields?: ReadonlyArray<string>
  /** Fields accepted by create; scope/audit fields are always filled by the repo. */
  creatableFields?: ReadonlyArray<string>
  /** Optional sort whitelist enforced by find/page as a defence in depth. */
  allowedSorts?: ReadonlyArray<string>
  softDeleteField?: string
  versionField?: string
}

/**
 * Segments that never name an entity property.
 *
 * `__proto__` / `constructor` / `prototype` are reachable on any object, so a
 * predicate path through them is not a column. MikroORM silently ignores such a
 * condition instead of failing, which *widens* the result set: a data policy aimed
 * at hiding rows would instead return every row in scope.
 */
const UNSAFE_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])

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

/** Convert the structured predicate AST to an ORM filter (parameterised). */
export function predicateToFilter<T extends object>(predicate: Predicate): FilterQuery<T> {
  if ('children' in predicate) {
    const children = predicate.children.map((child) => predicateToFilter<T>(child))
    return (predicate.op === 'and' ? { $and: children } : { $or: children }) as FilterQuery<T>
  }
  const operator = {
    eq: '$eq',
    in: '$in',
    lt: '$lt',
    lte: '$lte',
    gt: '$gt',
    gte: '$gte'
  }[predicate.op]
  const value = predicate.op === 'in' ? predicate.values : predicate.values[0]
  const snippets = predicate.field.split('.')
  let nested: Record<string, unknown> = { [operator]: value }
  for (let index = snippets.length - 1; index >= 0; index--) {
    nested = { [snippets[index]!]: nested }
  }
  return nested as FilterQuery<T>
}

/** Mandatory scope filter derived from the request context, never from input. */
export function scopeFilter<T extends object>(scope: Scope, fields: ScopeFieldMap): FilterQuery<T> {
  const filter: Record<string, unknown> = {}
  if (fields.tenantId) {
    if (!('tenantId' in scope) || !scope.tenantId) {
      throw new AuthorizationError(undefined, { reason: 'tenant scope required' })
    }
    filter[fields.tenantId] = scope.tenantId
  }
  if (fields.workspaceId) {
    if (scope.type !== 'workspace' && scope.type !== 'project') {
      throw new AuthorizationError(undefined, { reason: 'workspace scope required' })
    }
    filter[fields.workspaceId] = scope.workspaceId
  }
  if (fields.projectId) {
    if (scope.type !== 'project') throw new AuthorizationError(undefined, { reason: 'project scope required' })
    filter[fields.projectId] = scope.projectId
  }
  return filter as FilterQuery<T>
}

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof UniqueConstraintViolationException) return true
  const message = (error as Error)?.message ?? ''
  return /unique constraint|duplicate entry|SQLITE_CONSTRAINT/i.test(message)
}

/**
 * Base repository with mandatory scope and authorization context enforcement.
 * Business code never receives the raw EntityManager.
 */
export class BaseRepository<T extends object> {
  protected readonly entity: EntityClass<T>
  protected readonly resource: string
  protected readonly idField: string
  protected readonly scopeFields: ScopeFieldMap
  protected readonly updatableFields: ReadonlySet<string>
  protected readonly creatableFields: ReadonlySet<string> | undefined
  protected readonly allowedSorts: ReadonlySet<string> | undefined
  protected readonly softDeleteField: string | undefined
  protected readonly versionField: string | undefined

  constructor(protected readonly db: DatabaseService, options: RepositoryOptions<T>) {
    this.entity = options.entity
    this.resource = options.resource
    this.idField = options.idField
    this.scopeFields = deriveScopeFields(options.entity, options.scopeFields)
    this.updatableFields = new Set(options.updatableFields ?? [])
    this.creatableFields = options.creatableFields ? new Set(options.creatableFields) : undefined
    this.allowedSorts = options.allowedSorts ? new Set(options.allowedSorts) : undefined
    const props = db.raw.getMetadata().get(this.entity).props
    const hasProp = (name: string) => props.some((property) => property.name === name)
    if (!hasProp(this.idField)) {
      throw new Error(`Entity ${this.entity.name} has no primary-key property "${this.idField}"`)
    }
    this.softDeleteField =
      options.softDeleteField === undefined ? (hasProp('deletedAt') ? 'deletedAt' : undefined) : options.softDeleteField
    this.versionField =
      options.versionField === undefined ? (hasProp('version') ? 'version' : undefined) : options.versionField
  }

  /** Verify the branded context matches this repository's resource. */
  protected authorize(context: AuthorizationContext): void {
    if (!isAuthorizationContext(context)) throw new AuthorizationError()
    if (context.resource !== this.resource) {
      throw new AuthorizationError(undefined, { reason: 'resource mismatch' })
    }
  }

  /**
   * Reject predicate paths that cannot be a column of this entity.
   *
   * The predicate is already structurally valid; this is the entity-aware half.
   * It must fail closed: a dropped condition is indistinguishable from a wider
   * grant, so an unknown or prototype-reaching field is an authorization error
   * rather than a silently empty clause.
   */
  protected assertPredicateFields(predicate: Predicate): void {
    const properties = new Set(this.entityProperties())
    const visit = (node: Predicate): void => {
      if ('children' in node) {
        for (const child of node.children) visit(child)
        return
      }
      const segments = node.field.split('.')
      for (const segment of segments) {
        if (UNSAFE_PATH_SEGMENTS.has(segment)) {
          throw new AuthorizationError(undefined, { reason: `predicate path "${node.field}" is not a field` })
        }
      }
      if (!properties.has(segments[0]!)) {
        throw new AuthorizationError(undefined, { reason: `predicate field "${node.field}" does not exist` })
      }
    }
    visit(predicate)
  }

  /** Entity property names, cached per instance. */
  private entityPropertyNames?: ReadonlySet<string>
  private entityProperties(): ReadonlySet<string> {
    this.entityPropertyNames ??= new Set(
      this.db.raw
        .getMetadata()
        .get(this.entity)
        .props.map((property) => property.name)
    )
    return this.entityPropertyNames
  }

  protected mandatoryFilter(context: AuthorizationContext, where?: FilterQuery<T>): FilterQuery<T> {
    this.assertPredicateFields(context.rowPredicate)
    const clauses: FilterQuery<T>[] = [scopeFilter<T>(context.scope, this.scopeFields)]
    clauses.push(predicateToFilter<T>(context.rowPredicate))
    const softDeleteField = this.softDeleteField
    if (softDeleteField && !hasWhereField(where, softDeleteField)) {
      clauses.push({ [softDeleteField]: null } as FilterQuery<T>)
    }
    if (where && Object.keys(where as object).length > 0) clauses.push(where)
    return { $and: clauses } as FilterQuery<T>
  }

  async findById(context: AuthorizationContext, id: string, options: { includeDeleted?: boolean } = {}): Promise<Loaded<T>> {
    this.authorize(context)
    this.assertPredicateFields(context.rowPredicate)
    const clauses: FilterQuery<T>[] = [
      scopeFilter<T>(context.scope, this.scopeFields),
      predicateToFilter<T>(context.rowPredicate),
      { [this.idField]: id } as FilterQuery<T>
    ]
    if (this.softDeleteField && !options.includeDeleted) {
      clauses.push({ [this.softDeleteField]: null } as FilterQuery<T>)
    }
    const result = await this.uow((em) =>
      em.findOne(ormEntity(this.entity), ormWhere({ $and: clauses } as FilterQuery<T>))
    )
    if (!result) throw new NotFoundError()
    return loaded<T>(result)
  }

  async requireById(context: AuthorizationContext, id: string): Promise<Loaded<T>> {
    return this.findById(context, id)
  }

  async findOne(context: AuthorizationContext, where: FilterQuery<T> = {}): Promise<Loaded<T> | null> {
    this.authorize(context)
    return this.uow(async (em) => {
      const result = await em.findOne(ormEntity(this.entity), ormWhere(this.mandatoryFilter(context, where)))
      return result ? loaded<T>(result) : null
    })
  }

  async find(context: AuthorizationContext, where: FilterQuery<T> = {}, options: { limit?: number; offset?: number; orderBy?: Record<string, 'asc' | 'desc'> } = {}): Promise<Loaded<T>[]> {
    this.authorize(context)
    this.assertSortFields(Object.keys(options.orderBy ?? {}))
    return this.uow(async (em) => {
      const rows = await em.find(ormEntity(this.entity), ormWhere(this.mandatoryFilter(context, where)), {
        limit: options.limit,
        offset: options.offset,
        orderBy: options.orderBy
      } as unknown as Parameters<typeof em.find>[2])
      return rows.map((row) => loaded<T>(row))
    })
  }

  /** List with the shared pagination contract and stable ordering. */
  async page(context: AuthorizationContext, query: PageQuery, where: FilterQuery<T> = {}): Promise<PageResult<Loaded<T>>> {
    this.authorize(context)
    const orderBy = Object.fromEntries(query.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as Record<string, 'asc' | 'desc'>
    this.assertSortFields(Object.keys(orderBy))
    const [items, total] = await this.uow(async (em) => {
      const [rows, count] = await em.findAndCount(ormEntity(this.entity), ormWhere(this.mandatoryFilter(context, where)), {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        orderBy
      } as unknown as Parameters<typeof em.findAndCount>[2])
      return [rows.map((row) => loaded<T>(row)), count] as const
    })
    return { items, total, page: query.page, pageSize: query.pageSize }
  }

  async count(context: AuthorizationContext, where: FilterQuery<T> = {}): Promise<number> {
    this.authorize(context)
    return this.uow((em) => em.count(ormEntity(this.entity), ormWhere(this.mandatoryFilter(context, where))))
  }

  async exists(context: AuthorizationContext, id: string): Promise<boolean> {
    this.authorize(context)
    return (await this.uow((em) =>
      em.count(ormEntity(this.entity), ormWhere(this.mandatoryFilter(context, { [this.idField]: id } as FilterQuery<T>)))
    )) > 0
  }

  async create(context: AuthorizationContext, data: Record<string, unknown>): Promise<Loaded<T>> {
    this.authorize(context)
    const payload = this.prepareCreate(context, data)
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
    context: AuthorizationContext,
    id: string,
    data: Record<string, unknown>,
    options: { expectedVersion?: number } = {}
  ): Promise<Loaded<T>> {
    this.authorize(context)
    if (this.updatableFields.size === 0) throw new Error('Repository update fields are not configured')
    const patch: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data)) {
      if (PROTECTED_FIELDS.has(key) || key === this.idField) throw new ConflictError(undefined, { field: key, reason: 'protected field' })
      if (!this.updatableFields.has(key) && !this.updatableFields.has('*')) {
        throw new ConflictError(undefined, { field: key, reason: 'field not updatable' })
      }
      patch[key] = value
    }
    if (Object.keys(patch).length === 0) return this.findById(context, id)
    try {
      return await this.uow(async (em) => {
        const row = await em.findOne(ormEntity(this.entity), ormWhere({ ...this.mandatoryFilter(context), [this.idField]: id } as FilterQuery<T>))
        if (!row) throw new NotFoundError()
        const entity = loaded<T>(row)
        if (options.expectedVersion !== undefined) {
          if (!this.versionField) {
            throw new Error('expectedVersion was supplied but this repository has no version field')
          }
          const current = (entity as Record<string, unknown>)[this.versionField]
          if (current !== options.expectedVersion) {
            throw new ConflictError(ResourceCodes.VERSION_CONFLICT)
          }
        }
        Object.assign(entity, patch, { updatedBy: context.principal.id, updatedAt: new Date() })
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

  async delete(context: AuthorizationContext, id: string): Promise<boolean> {
    this.authorize(context)
    return this.uow(async (em) => {
      const row = await em.findOne(ormEntity(this.entity), ormWhere({ ...this.mandatoryFilter(context), [this.idField]: id } as FilterQuery<T>))
      if (!row) return false
      const entity = loaded<T>(row)
      if (this.softDeleteField) {
        ;(entity as Record<string, unknown>)[this.softDeleteField] = new Date()
        ;(entity as Record<string, unknown>).updatedBy = context.principal.id
        await em.flush()
      } else {
        em.remove(entity)
        await em.flush()
      }
      return true
    })
  }

  private assertSortFields(fields: ReadonlyArray<string>): void {
    if (!this.allowedSorts) return
    for (const field of fields) {
      if (!this.allowedSorts.has(field)) {
        throw new ValidationError(
          [{ field: 'sort', code: 'SORT_NOT_ALLOWED', message: `Sorting by "${field}" is not allowed` }],
          CommonCodes.INVALID_ARGUMENT
        )
      }
    }
  }

  protected prepareCreate(context: AuthorizationContext, data: Record<string, unknown>): Record<string, unknown> {
    // Reject a context that is too shallow for the entity's declared scope
    // (e.g. creating a workspace row from tenant scope) instead of writing a
    // row with an empty scope column.
    scopeFilter<T>(context.scope, this.scopeFields)
    const payload: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(data)) {
      if (PROTECTED_FIELDS.has(key) || key === this.idField) continue
      if (this.creatableFields && !this.creatableFields.has(key) && !this.creatableFields.has('*')) {
        throw new ConflictError(undefined, { field: key, reason: 'field not creatable' })
      }
      payload[key] = value
    }
    const scope = context.scope
    if (this.scopeFields.tenantId && 'tenantId' in scope) payload[this.scopeFields.tenantId] = scope.tenantId
    if (this.scopeFields.workspaceId && (scope.type === 'workspace' || scope.type === 'project')) {
      payload[this.scopeFields.workspaceId] = scope.workspaceId
    }
    if (this.scopeFields.projectId && scope.type === 'project') payload[this.scopeFields.projectId] = scope.projectId
    payload.createdBy = context.principal.id
    payload.updatedBy = context.principal.id
    return payload
  }

  protected async uow<R>(fn: (em: AppEntityManager) => Promise<R>): Promise<R> {
    if (this.db.hasUnitOfWork) return fn(this.db.em())
    return this.db.withEntityManager(fn)
  }
}



/** EntityManager generic erases concrete entity props; use a structural object boundary. */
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

/** Scope values and optional field mapping for a system/application repository. */
export interface BoundaryRepositoryScope {
  /** Application boundary; added to every query when set. */
  applicationId?: string
  /** Tenant boundary; added to every query when set. */
  tenantId?: string
  /** Workspace boundary; added to every query when set. */
  workspaceId?: string
  /** Project boundary; added to every query when set. */
  projectId?: string
  /** Entity property names; defaults are the conventional camelCase names. */
  fields?: ScopeFieldMap & { applicationId?: string }
}

/** Find options accepted by {@link BoundaryRepository}. */
export interface BoundaryFindOptions<T extends object> {
  limit?: number
  offset?: number
  orderBy?: QueryOrderMap<T>
}

/**
 * Application/tenant scoped repository for system services and bootstraps.
 *
 * It never exposes the EntityManager. Every query ANDs the configured
 * application/tenant/workspace/project boundary; callers can only narrow the
 * result set. Request-level user scoping remains expressed through an
 * AuthorizationContext in {@link BaseRepository}.
 */
export class BoundaryRepository<T extends object> {
  private readonly applicationField: string | undefined
  private readonly scopeFields: ScopeFieldMap

  constructor(
    private readonly db: DatabaseService,
    private readonly entity: EntityClass<T>,
    private readonly scope: BoundaryRepositoryScope
  ) {
    this.applicationField = scope.fields?.applicationId ?? (scope.applicationId !== undefined ? 'applicationId' : undefined)
    this.scopeFields = scope.fields ?? {
      ...(scope.tenantId !== undefined ? { tenantId: 'tenantId' } : {}),
      ...(scope.workspaceId !== undefined ? { workspaceId: 'workspaceId' } : {}),
      ...(scope.projectId !== undefined ? { projectId: 'projectId' } : {})
    }
  }

  private boundary(): FilterQuery<T> {
    const filter: Record<string, unknown> = {}
    if (this.applicationField && this.scope.applicationId !== undefined) {
      filter[this.applicationField] = this.scope.applicationId
    }
    if (this.scopeFields.tenantId && this.scope.tenantId !== undefined) filter[this.scopeFields.tenantId] = this.scope.tenantId
    if (this.scopeFields.workspaceId && this.scope.workspaceId !== undefined) filter[this.scopeFields.workspaceId] = this.scope.workspaceId
    if (this.scopeFields.projectId && this.scope.projectId !== undefined) filter[this.scopeFields.projectId] = this.scope.projectId
    return filter as FilterQuery<T>
  }

  private where(where?: FilterQuery<T>): FilterQuery<T> {
    return { $and: [this.boundary(), where ?? {}] } as FilterQuery<T>
  }

  async findOne(where?: FilterQuery<T>): Promise<Loaded<T> | null> {
    return this.db.withEntityManager(async (em) => {
      const row = await em.findOne(ormEntity(this.entity), ormWhere(this.where(where)))
      return row ? loaded<T>(row) : null
    })
  }

  async find(where?: FilterQuery<T>, options: BoundaryFindOptions<T> = {}): Promise<Loaded<T>[]> {
    return this.db.withEntityManager(async (em) => {
      const rows = await em.find(ormEntity(this.entity), ormWhere(this.where(where)), {
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
        ...(options.offset !== undefined ? { offset: options.offset } : {}),
        ...(options.orderBy !== undefined ? { orderBy: options.orderBy } : {})
      } as unknown as Parameters<typeof em.find>[2])
      return rows.map((row) => loaded<T>(row))
    })
  }

  async findAndCount(where?: FilterQuery<T>, options: BoundaryFindOptions<T> = {}): Promise<[Loaded<T>[], number]> {
    return this.db.withEntityManager(async (em) => {
      const [rows, total] = await em.findAndCount(ormEntity(this.entity), ormWhere(this.where(where)), {
        ...(options.limit !== undefined ? { limit: options.limit } : {}),
        ...(options.offset !== undefined ? { offset: options.offset } : {}),
        ...(options.orderBy !== undefined ? { orderBy: options.orderBy } : {})
      } as unknown as Parameters<typeof em.findAndCount>[2])
      return [rows.map((row) => loaded<T>(row)), total]
    })
  }

  async count(where?: FilterQuery<T>): Promise<number> {
    return this.db.withEntityManager((em) => em.count(ormEntity(this.entity), ormWhere(this.where(where))))
  }

  async create(data: Record<string, unknown>): Promise<Loaded<T>> {
    return this.db.withEntityManager(async (em) => {
      const entity = em.create(ormEntity(this.entity), this.withScope(data) as unknown as Parameters<typeof em.create>[1])
      em.persist(entity)
      await em.flush()
      return loaded<T>(entity)
    })
  }

  async persist(entity: T): Promise<void> {
    this.db.em().persist(entity)
  }

  async remove(entity: T): Promise<void> {
    this.db.em().remove(entity)
  }

  async flush(): Promise<void> {
    await this.db.flush()
  }

  async nativeUpdate(where: FilterQuery<T>, patch: Record<string, unknown>): Promise<number> {
    return this.db.withEntityManager((em) =>
      em.nativeUpdate(
        ormEntity(this.entity),
        ormWhere(this.where(where)),
        patch as unknown as Parameters<typeof em.nativeUpdate>[2]
      )
    )
  }

  async nativeDelete(where?: FilterQuery<T>): Promise<number> {
    return this.db.withEntityManager((em) => em.nativeDelete(ormEntity(this.entity), ormWhere(this.where(where))))
  }

  private withScope(data: Record<string, unknown>): RequiredEntityData<T> {
    const payload = { ...data } as Record<string, unknown>
    const assign = (field: string | undefined, value: string | undefined): void => {
      if (!field || value === undefined) return
      const existing = payload[field]
      if (existing !== undefined && existing !== value) {
        throw new ConflictError(undefined, { field, reason: 'scope mismatch' })
      }
      payload[field] = value
    }
    assign(this.applicationField, this.scope.applicationId)
    assign(this.scopeFields.tenantId, this.scope.tenantId)
    assign(this.scopeFields.workspaceId, this.scope.workspaceId)
    assign(this.scopeFields.projectId, this.scope.projectId)
    return payload as RequiredEntityData<T>
  }
}

function hasWhereField(where: FilterQuery<unknown> | undefined, field: string): boolean {
  if (!where) return false
  return field in (where as Record<string, unknown>)
}

/** Explicit tenant-scoped repository. */
export class TenantRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: deriveScopeFields(options.entity, options.scopeFields, 'tenant')
    })
  }
}

/** Workspace repository adds workspace scope on top of tenant. */
export class WorkspaceRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: deriveScopeFields(options.entity, options.scopeFields, 'workspace')
    })
  }
}

/** Project repository adds project scope. */
export class ProjectRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: deriveScopeFields(options.entity, options.scopeFields, 'project')
    })
  }
}

/**
 * Operations repository for audited cross-tenant operations. It never accepts
 * an `ignoreTenant` flag: the caller must present an explicit tenant scope and
 * an operations resource grant.
 */
export class OperationsRepository<T extends object> extends TenantRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, options)
  }

  protected override authorize(context: AuthorizationContext): void {
    super.authorize(context)
    if (!context.resource.endsWith(':operate')) {
      throw new AuthorizationError(undefined, { reason: 'operations resource required' })
    }
  }
}
