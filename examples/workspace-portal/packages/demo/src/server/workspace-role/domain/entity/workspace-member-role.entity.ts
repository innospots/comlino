import { Entity, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, WorkspaceEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import type { WorkspaceRoleCode } from '../constants/workspace-role.constants.js'

@Entity({ tableName: 'demo_workspace_member_role' })
@Unique({ properties: ['workspaceId', 'userId'] })
export class WorkspaceMemberRoleEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  memberRoleId: string = createEntityId(WorkspaceMemberRoleEntity)

  static override idPrefix(): string {
    return 'wmr'
  }

  @Property({ type: 'string', length: FIELD_LENGTH.id })
  userId!: string

  @Property({ type: 'string', length: 32 })
  roleCode: WorkspaceRoleCode = 'workspace-viewer'

  @Property({ type: 'string', length: 64, nullable: true })
  bindingId?: string
}
