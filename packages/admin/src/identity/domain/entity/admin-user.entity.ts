/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user, credential and session tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { ADMIN_USER_TYPE_DEFAULT, UserBase } from '@comlino/console'

@Entity({ tableName: 'adm_user' })
@Unique({ properties: ['applicationId', 'usernameNormalized'] })
@Unique({ properties: ['applicationId', 'emailNormalized'] })
@Unique({ properties: ['applicationId', 'phoneNormalized'] })
/** Admin user table. */
export class AdminUserEntity extends UserBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  userId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  /**
   * Consuming-side user classification (for example role/team segmentation).
   * Values are free-form; defaults to `opt` (operations backend).
   */
  @Property({ type: 'string', length: FIELD_LENGTH.short })
  @Index()
  userType = ADMIN_USER_TYPE_DEFAULT

  /** Reserved effective scope/realm for the user; null when not assigned. */
  @Property({ type: 'string', length: FIELD_LENGTH.short, nullable: true })
  @Index()
  realm?: string

  static override idPrefix(): string {
    return 'usr'
  }
}
