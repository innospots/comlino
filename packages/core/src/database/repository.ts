/**
 * Authorization-aware repositories.
 *
 * Every query ANDs the mandatory scope boundary, the branded authorization row
 * predicate and the caller filter. User filters can never OR around scope. Updates
 * use explicit field whitelists and optimistic locking when enabled.
 */
import type { EntityClass, FilterQuery, Loaded } from '@mikro-orm/core'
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

/** Maps logical scope fields to entity property names. */
export interface ScopeFieldMap {
  tenantId?: string
  workspaceId?: string
  projectId?: string
  organizationId?: string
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
  'organizationId',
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
  if (fields.organizationId) {
    if (scope.type !== 'organization') throw new AuthorizationError(undefined, { reason: 'organization scope required' })
    filter[fields.organizationId] = scope.organizationId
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
    this.scopeFields = options.scopeFields ?? {}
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
    const result = await this.uow((em) => em.findOne(this.entity, { $and: clauses } as FilterQuery<T>))
    if (!result) throw new NotFoundError()
    return result
  }

  async requireById(context: AuthorizationContext, id: string): Promise<Loaded<T>> {
    return this.findById(context, id)
  }

  async findOne(context: AuthorizationContext, where: FilterQuery<T> = {}): Promise<Loaded<T> | null> {
    this.authorize(context)
    return this.uow((em) => em.findOne(this.entity, this.mandatoryFilter(context, where) as never))
  }

  async find(context: AuthorizationContext, where: FilterQuery<T> = {}, options: { limit?: number; offset?: number; orderBy?: Record<string, 'asc' | 'desc'> } = {}): Promise<Loaded<T>[]> {
    this.authorize(context)
    this.assertSortFields(Object.keys(options.orderBy ?? {}))
    return this.uow((em) =>
      em.find(this.entity, this.mandatoryFilter(context, where) as never, {
        limit: options.limit,
        offset: options.offset,
        orderBy: options.orderBy as never
      })
    )
  }

  /** List with the shared pagination contract and stable ordering. */
  async page(context: AuthorizationContext, query: PageQuery, where: FilterQuery<T> = {}): Promise<PageResult<Loaded<T>>> {
    this.authorize(context)
    const orderBy = Object.fromEntries(query.sort?.map((sort) => [sort.field, sort.direction]) ?? []) as Record<string, 'asc' | 'desc'>
    this.assertSortFields(Object.keys(orderBy))
    const [items, total] = await this.uow((em) =>
      em.findAndCount(this.entity, this.mandatoryFilter(context, where) as never, {
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
        orderBy: orderBy as never
      })
    )
    return { items, total, page: query.page, pageSize: query.pageSize }
  }

  async count(context: AuthorizationContext, where: FilterQuery<T> = {}): Promise<number> {
    this.authorize(context)
    return this.uow((em) => em.count(this.entity, this.mandatoryFilter(context, where) as never))
  }

  async exists(context: AuthorizationContext, id: string): Promise<boolean> {
    this.authorize(context)
    return (await this.uow((em) => em.count(this.entity, this.mandatoryFilter(context, { [this.idField]: id } as FilterQuery<T>) as never))) > 0
  }

  async create(context: AuthorizationContext, data: Record<string, unknown>): Promise<Loaded<T>> {
    this.authorize(context)
    const payload = this.prepareCreate(context, data)
    try {
      return await this.uow(async (em) => {
        const entity = em.create(this.entity, payload as never)
        em.persist(entity)
        await em.flush()
        return entity as Loaded<T>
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
        const entity = await em.findOne(this.entity, { ...this.mandatoryFilter(context), [this.idField]: id } as never)
        if (!entity) throw new NotFoundError()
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
        return entity as Loaded<T>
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
      const entity = await em.findOne(this.entity, { ...this.mandatoryFilter(context), [this.idField]: id } as never)
      if (!entity) return false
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
    if (this.scopeFields.organizationId && scope.type === 'organization') payload[this.scopeFields.organizationId] = scope.organizationId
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

function hasWhereField(where: FilterQuery<unknown> | undefined, field: string): boolean {
  if (!where) return false
  return field in (where as Record<string, unknown>)
}

/** Explicit tenant-scoped repository. */
export class TenantRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: { tenantId: 'tenantId', ...options.scopeFields }
    })
  }
}

/** Workspace repository adds workspace scope on top of tenant. */
export class WorkspaceRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: { tenantId: 'tenantId', workspaceId: 'workspaceId', ...options.scopeFields }
    })
  }
}

/** Project repository adds project scope. */
export class ProjectRepository<T extends object> extends BaseRepository<T> {
  constructor(db: DatabaseService, options: Omit<RepositoryOptions<T>, 'scopeFields'> & { scopeFields?: ScopeFieldMap }) {
    super(db, {
      ...options,
      scopeFields: { tenantId: 'tenantId', workspaceId: 'workspaceId', projectId: 'projectId', ...options.scopeFields }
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
