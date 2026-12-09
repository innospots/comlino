/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import type { FieldAccess, Predicate, ScopeType, SubjectType } from '@comlino/base'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import type { BindingStatus } from './binding-status.types.js'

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
