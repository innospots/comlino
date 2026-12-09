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
