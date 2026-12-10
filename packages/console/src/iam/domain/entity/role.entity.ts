/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import type { RoleStatus } from '../types/role-status.types.js'

@Entity({ abstract: true })
/** Shared role columns for realm-specific role tables. */
export abstract class RoleBase extends ApplicationScopedEntity {
  abstract roleId: string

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
