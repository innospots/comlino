/**
 * File metadata persistence entity.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AuditableEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_file' })
@Unique({ properties: ['objectKey'] })
/** File metadata row; object bytes live in StorageService. */
export class FileRecord extends AuditableEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  fileId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'fil'
  }

  @Property({ type: 'string', length: 64 })
  @Index()
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  realm!: 'admin' | 'portal' | 'standalone'

  @Property({ type: 'string', length: 128 })
  @Index()
  scopeKey!: string

  @Property({ type: 'string', length: 32 })
  tenantId = ''

  @Property({ type: 'string', length: 32 })
  ownerId!: string

  @Property({ type: 'string', length: 512 })
  objectKey!: string

  @Property({ type: 'string', length: 256 })
  name!: string

  @Property({ type: 'string', length: 128 })
  mime = 'application/octet-stream'

  @Property({ type: 'bigint' })
  size = 0

  @Property({ type: 'string', length: 128 })
  digest!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DELETED' = 'ACTIVE'
}

/** All file persistence entities. */
export const FILE_ENTITIES = [FileRecord]
