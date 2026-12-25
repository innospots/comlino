/**
 * Shared Portal persistence entities.
 *
 * The Portal realm owns the tables, but Admin operations are allowed to read
 * them through shared Console persistence classes. Keeping these entities in
 * Console prevents `@comlino/admin` from importing `@comlino/portal`.
 */

import { Entity, PrimaryKey, Unique } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { UserBase } from './user.entity.js'

@Entity({ tableName: 'ptl_user' })
@Unique({ properties: ['applicationId', 'usernameNormalized'] })
@Unique({ properties: ['applicationId', 'emailNormalized'] })
@Unique({ properties: ['applicationId', 'phoneNormalized'] })
/** Portal user table shared with controlled Admin operations readers. */
export class PortalUserEntity extends UserBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  userId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'usr'
  }
}
