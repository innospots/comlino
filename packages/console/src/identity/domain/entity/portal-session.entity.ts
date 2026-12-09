/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { SessionBase } from './session.entity.js'

@Entity({ tableName: 'ptl_session' })
@Unique({ properties: ['sessionHash'] })
/** Portal session table. */
export class PortalSessionEntity extends SessionBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  sessionId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'ses'
  }

}
