/**
 * Entity scope metadata derived exclusively from entity inheritance.
 *
 * Scope conditions are a property of the table's data domain, not of the route
 * or a configuration switch. `ProjectEntity` → project, `WorkspaceEntity` →
 * workspace, `TenantEntity` → tenant, everything else → global.
 */
import type { EntityClass, EntityMetadata } from '@mikro-orm/core'
import { ApplicationScopedEntity, ProjectEntity, TenantEntity, WorkspaceEntity } from './entity.js'

/** Data domain declared by an entity base class. */
export type EntityScopeLevel = 'global' | 'tenant' | 'workspace' | 'project'

/** Entity property names holding application and data-domain boundaries. */
export interface EntityScopeFieldMap {
  applicationId?: string
  tenantId?: string
  workspaceId?: string
  projectId?: string
}

/** Resolved scope metadata for one entity. */
export interface EntityScopeMetadata {
  level: EntityScopeLevel
  fields: EntityScopeFieldMap
  /** Optional explanation for a global table (never used to choose the level). */
  globalReason?: string
}

interface EntityClassWithScope {
  SCOPE_FIELDS?: Partial<EntityScopeFieldMap>
  GLOBAL_REASON?: string
}

/**
 * Resolve an entity's data domain from its prototype chain.
 *
 * Order matters: `ProjectEntity extends WorkspaceEntity extends TenantEntity`,
 * so the narrowest base must be checked first.
 */
export function entityScopeOf<T extends object>(entity: EntityClass<T>): EntityScopeMetadata {
  const statics = entity as unknown as EntityClassWithScope
  const baseFields = (level: EntityScopeLevel): EntityScopeFieldMap => {
    const defaults: EntityScopeFieldMap =
      level === 'project'
        ? { tenantId: 'tenantId', workspaceId: 'workspaceId', projectId: 'projectId' }
        : level === 'workspace'
          ? { tenantId: 'tenantId', workspaceId: 'workspaceId' }
          : level === 'tenant'
            ? { tenantId: 'tenantId' }
            : {}
    if (level !== 'global') return { ...defaults, ...(statics.SCOPE_FIELDS ?? {}) }
    return { ...(statics.SCOPE_FIELDS ?? {}) }
  }
  const extendsBase = (base: { prototype: object }): boolean =>
    (entity as unknown) === base ||
    entity.prototype instanceof (base as unknown as new () => object)

  if (extendsBase(ProjectEntity)) {
    return { level: 'project', fields: baseFields('project') }
  }
  if (extendsBase(WorkspaceEntity)) {
    return { level: 'workspace', fields: baseFields('workspace') }
  }
  if (extendsBase(TenantEntity)) {
    return { level: 'tenant', fields: baseFields('tenant') }
  }
  // ApplicationScopedEntity adds applicationId; it is still a global (no tenant) table.
  const fields: EntityScopeFieldMap = extendsBase(ApplicationScopedEntity)
    ? { applicationId: 'applicationId', ...(statics.SCOPE_FIELDS ?? {}) }
    : { ...(statics.SCOPE_FIELDS ?? {}) }
  const metadata: EntityScopeMetadata = { level: 'global', fields }
  if (typeof statics.GLOBAL_REASON === 'string' && statics.GLOBAL_REASON.trim() !== '') {
    metadata.globalReason = statics.GLOBAL_REASON
  }
  return metadata
}

/** Diagnostics entry for startup logging. */
export interface EntityScopeCatalogEntry {
  entity: string
  table: string
  level: EntityScopeLevel
  fields: EntityScopeFieldMap
  scopeColumnsPresent: ReadonlyArray<string>
  globalReason?: string
}

/**
 * Validate entity scope metadata against the ORM schema metadata.
 *
 * A scoped entity must actually own its scope columns. Global entities that
 * happen to carry `tenantId`-like columns are allowed (tenant directory, IAM
 * bindings, audit logs) and reported for review rather than rejected.
 */
export function validateEntityScopeCatalog(
  metadata: ReadonlyArray<EntityMetadata>
): EntityScopeCatalogEntry[] {
  const entries: EntityScopeCatalogEntry[] = []
  for (const table of metadata) {
    const entity = table.class as unknown as EntityClass<object> | undefined
    if (!entity) continue
    const scope = entityScopeOf(entity)
    const props = new Set(table.props.map((property) => property.name))
    if (scope.level !== 'global') {
      for (const field of Object.values(scope.fields)) {
        if (field && !props.has(field)) {
          throw new Error(
            `ENTITY_SCOPE_MISMATCH: entity ${table.className} (${table.tableName}) ` +
              `is ${scope.level}-scoped but has no property "${field}"`
          )
        }
      }
    }
    const scopeColumnsPresent = ['tenantId', 'workspaceId', 'projectId'].filter((name) => props.has(name))
    const entry: EntityScopeCatalogEntry = {
      entity: table.className,
      table: table.tableName,
      level: scope.level,
      fields: scope.fields,
      scopeColumnsPresent
    }
    if (scope.globalReason !== undefined) entry.globalReason = scope.globalReason
    entries.push(entry)
  }
  return entries
}
