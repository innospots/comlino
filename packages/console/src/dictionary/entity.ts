/**
 * Dictionary persistence entities.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_dictionary' })
@Unique({ properties: ['applicationId', 'scopeKey', 'namespace', 'code'] })
/** Application- or tenant-scoped dictionary header. */
export class DictionaryEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  dictionaryId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'dic'
  }

  @Property({ type: 'string', length: 64 })
  applicationId!: string

  @Property({ type: 'string', length: 128 })
  scopeKey = 'app'

  @Property({ type: 'string', length: 64 })
  namespace!: string

  @Property({ type: 'string', length: 64 })
  code!: string

  @Property({ type: 'string', length: 128 })
  labelKey!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'DISABLED' = 'ACTIVE'

  @Property({ type: 'boolean' })
  system = true
}

@Entity({ tableName: 'cm_dictionary_item' })
@Unique({ properties: ['dictionaryId', 'value'] })
/** Dictionary item with localized labels. */
export class DictionaryItemEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  dictionaryItemId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'dit'
  }

  @Property({ type: 'string', length: 32 })
  dictionaryId!: string

  @Property({ type: 'string', length: 128 })
  value!: string

  @Property({ type: 'string', length: 256, nullable: true })
  labelKey?: string

  @Property({ type: 'json' })
  labelI18n: Record<string, string> = {}

  @Property({ type: 'integer' })
  sortOrder = 0

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'INACTIVE' = 'ACTIVE'
}

/** All dictionary persistence entities. */
export const DICTIONARY_ENTITIES = [DictionaryEntity, DictionaryItemEntity]
