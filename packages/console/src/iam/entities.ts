/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import type { FieldAccess, Predicate, ScopeType, SubjectType } from '@comlino/base'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

/** Role lifecycle status. */
export type RoleStatus = 'ACTIVE' | 'DISABLED'
/** Role binding lifecycle status. */
export type BindingStatus = 'ACTIVE' | 'REVOKED'
/** Grant effect; explicit DENY wins. */
export type GrantEffect = 'ALLOW' | 'DENY'

@Entity({ abstract: true })
/** Shared role columns for realm-specific role tables. */
export abstract class RoleBase extends AdminEntity {
  /** Empty string for Admin roles; required tenant id for Portal roles. */
  @Property({ type: 'string', length: 32 })
  tenantId = ''

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 512, nullable: true })
  description?: string

  @Property({ type: 'string', length: 16 })
  status: RoleStatus = 'ACTIVE'

  /** Built-in template marker; templates are seeded idempotently. */
  @Property({ type: 'boolean' })
  system = false
}

@Entity({ tableName: 'adm_role' })
@Unique({ properties: ['applicationId', 'tenantId', 'code'] })
/** Admin role table. */
export class AdminRoleEntity extends RoleBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  roleId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'rol'
  }

}

@Entity({ tableName: 'ptl_role' })
@Unique({ properties: ['applicationId', 'tenantId', 'code'] })
/** Portal role table. */
export class PortalRoleEntity extends RoleBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  roleId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'rol'
  }

}

@Entity({ abstract: true })
/** Shared role-binding columns for realm-specific tables. */
export abstract class RoleBindingBase extends AdminEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  roleId!: string

  @Property({ type: 'string', length: 16 })
  subjectType!: SubjectType

  @Property({ type: 'string', length: 32 })
  @Index()
  subjectId!: string

  @Property({ type: 'string', length: 16 })
  scopeType: ScopeType = 'tenant'

  @Property({ type: 'string', length: 32 })
  tenantId = ''

  @Property({ type: 'string', length: 32, nullable: true })
  organizationId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  workspaceId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  projectId?: string

  @Property({ type: 'datetime', nullable: true })
  validFrom?: Date

  @Property({ type: 'datetime', nullable: true })
  validUntil?: Date

  @Property({ type: 'string', length: 16 })
  status: BindingStatus = 'ACTIVE'
}

@Entity({ tableName: 'adm_role_binding' })
/** Admin role binding table. */
export class AdminRoleBindingEntity extends RoleBindingBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  roleBindingId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'rbd'
  }

}

@Entity({ tableName: 'ptl_role_binding' })
/** Portal role binding table. */
export class PortalRoleBindingEntity extends RoleBindingBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  roleBindingId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'rbd'
  }

}

@Entity({ tableName: 'cm_permission_grant' })
@Unique({ properties: ['applicationId', 'realm', 'roleId', 'resourceKey'] })
/** Resource grant attached to a role. */
export class PermissionGrantEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  grantId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'grt'
  }

  @Property({ type: 'string', length: 64 })
  @Index()
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  realm!: 'admin' | 'portal' | 'standalone'

  @Property({ type: 'string', length: 32 })
  @Index()
  roleId!: string

  @Property({ type: 'string', length: 256 })
  resourceKey!: string

  @Property({ type: 'string', length: 8 })
  effect: GrantEffect = 'ALLOW'

  @Property({ type: 'string', length: 32, nullable: true })
  dataPolicyId?: string

  @Property({ type: 'string', length: 32, nullable: true })
  fieldPolicyId?: string

  @Property({ type: 'json', nullable: true })
  fieldPolicy?: Record<string, FieldAccess>
}

@Entity({ tableName: 'cm_data_policy' })
@Unique({ properties: ['applicationId', 'realm', 'resourceKey', 'kind', 'tenantId'] })
/** Row/field data policy attached to a grant. */
export class DataPolicyEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  dataPolicyId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'dpl'
  }

  @Property({ type: 'string', length: 64 })
  @Index()
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  realm!: 'admin' | 'portal' | 'standalone'

  @Property({ type: 'string', length: 32 })
  tenantId = ''

  @Property({ type: 'string', length: 256 })
  resourceKey!: string

  @Property({ type: 'string', length: 32 })
  kind: 'SELF' | 'ORGANIZATION' | 'ORGANIZATION_TREE' | 'WORKSPACE' | 'PROJECT' | 'TENANT' | 'CUSTOM' | 'OPERATIONS' = 'CUSTOM'

  @Property({ type: 'json', nullable: true })
  expressionJson?: Predicate

  @Property({ type: 'json', nullable: true })
  fieldPolicyJson?: Record<string, FieldAccess>

  @Property({ type: 'integer' })
  version = 1

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DISABLED' = 'ACTIVE'
}

/** Realm-specific IAM role and binding entities. */
export interface IamEntitySet {
  role: typeof AdminRoleEntity | typeof PortalRoleEntity
  roleBinding: typeof AdminRoleBindingEntity | typeof PortalRoleBindingEntity
  grant: typeof PermissionGrantEntity
  dataPolicy: typeof DataPolicyEntity
}

/** Select the IAM entities for one realm. */
export function iamEntitiesFor(realm: 'admin' | 'portal'): IamEntitySet {
  return realm === 'admin'
    ? {
        role: AdminRoleEntity,
        roleBinding: AdminRoleBindingEntity,
        grant: PermissionGrantEntity,
        dataPolicy: DataPolicyEntity
      }
    : {
        role: PortalRoleEntity,
        roleBinding: PortalRoleBindingEntity,
        grant: PermissionGrantEntity,
        dataPolicy: DataPolicyEntity
      }
}

/** All IAM entities for schema registration. */
export const ALL_IAM_ENTITIES = [
  AdminRoleEntity,
  PortalRoleEntity,
  AdminRoleBindingEntity,
  PortalRoleBindingEntity,
  PermissionGrantEntity,
  DataPolicyEntity
]
