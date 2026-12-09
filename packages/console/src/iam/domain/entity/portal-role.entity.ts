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
