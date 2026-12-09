/**
 * Dictionary persistence entities.
 */

import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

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
