/**
 * Settings persistence entity.
 */
import { Entity, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: 'cm_setting' })
@Unique({ properties: ['applicationId', 'realm', 'scopeKey', 'key'] })
/** Stored setting override for an application/tenant/user scope. */
export class SettingEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  settingId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'set'
  }

  @Property({ type: 'string', length: 64 })
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  realm!: 'admin' | 'portal' | 'standalone'

  /** `app`, `tenant:<id>` or `user:<id>` (non-null canonical scope). */
  @Property({ type: 'string', length: 128 })
  scopeKey!: string

  @Property({ type: 'string', length: 128 })
  key!: string

  @Property({ type: 'json', nullable: true })
  valueJson?: unknown

  @Property({ type: 'integer' })
  version = 1

  @Property({ type: 'string', length: 64 })
  updatedBy = 'system'
}

/** All settings persistence entities. */
export const SETTING_ENTITIES = [SettingEntity]
