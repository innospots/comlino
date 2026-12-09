/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { RoleBase } from './role.entity.js'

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
