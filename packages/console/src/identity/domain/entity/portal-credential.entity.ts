/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { CredentialBase } from './credential.entity.js'

@Entity({ tableName: 'ptl_credential' })
@Unique({ properties: ['applicationId', 'type', 'identifier'] })
/** Portal password credential table. */
export class PortalCredentialEntity extends CredentialBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  credentialId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'crd'
  }

}
