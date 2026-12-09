import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH, ProjectEntity } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'demo_project_task' })
export class ProjectTaskEntity extends ProjectEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  taskId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'tsk'
  }

  @Property({ type: 'string', length: 128 })
  title!: string

  @Property({ type: 'string', length: 512 })
  detail!: string

  @Property({ type: 'string', length: 16 })
  @Index()
  status: 'OPEN' | 'DONE' = 'OPEN'
}
