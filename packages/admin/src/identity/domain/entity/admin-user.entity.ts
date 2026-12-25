/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user, credential and session tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { UserBase } from '@comlino/console'

@Entity({ tableName: 'adm_user' })
@Unique({ properties: ['applicationId', 'usernameNormalized'] })
@Unique({ properties: ['applicationId', 'emailNormalized'] })
@Unique({ properties: ['applicationId', 'phoneNormalized'] })
/** Admin user table. */
export class AdminUserEntity extends UserBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  userId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'usr'
  }

}
