import { Entity, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, WorkspaceEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'ptl_workspace_member' })
@Unique({ properties: ['workspaceId', 'userId'] })
export class WorkspaceMemberEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  workspaceMemberId = createEntityId(WorkspaceMemberEntity)

  static override idPrefix(): string {
    return 'wmb'
  }

  @Property({ type: 'string', length: FIELD_LENGTH.id })
  userId!: string
}
