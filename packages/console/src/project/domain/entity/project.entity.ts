/**
 * Project persistence entity.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { WorkspaceEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_project' })
@Unique({ properties: ['tenantId', 'workspaceId', 'code'] })
/** Tenant/workspace-scoped project. */
export class ProjectEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  projectId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'prj'
  }

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DISABLED' = 'ACTIVE'
}

/** All project persistence entities. */
export const PROJECT_ENTITIES = [ProjectEntity]
