/**
 * Workspace persistence entity.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { TenantEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_workspace' })
@Unique({ properties: ['tenantId', 'code'] })
/** Tenant-scoped workspace. */
export class WorkspaceEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  workspaceId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'wsp'
  }

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DISABLED' = 'ACTIVE'
}

/** All workspace persistence entities. */
export const WORKSPACE_ENTITIES = [WorkspaceEntity]
