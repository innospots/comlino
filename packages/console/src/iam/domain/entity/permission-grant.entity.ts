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
import type { GrantEffect } from './grant-effect.types.js'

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
