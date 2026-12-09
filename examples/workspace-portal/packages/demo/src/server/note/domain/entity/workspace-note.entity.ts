import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, WorkspaceEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'demo_workspace_note' })
export class WorkspaceNoteEntity extends WorkspaceEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  noteId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'wno'
  }

  @Property({ type: 'string', length: 128 })
  title!: string

  @Property({ type: 'string', length: 512 })
  content!: string

  @Property({ type: 'string', length: 32 })
  @Index()
  status: 'ACTIVE' | 'ARCHIVED' = 'ACTIVE'
}
