/**
 * Identity persistence entities.
 *
 * Separate Admin and Portal user/credential/session/API-key tables keep realms
 * isolated while sharing the same service logic.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { ApiKeyBase } from './api-key.entity.js'

@Entity({ tableName: 'adm_api_key' })
@Unique({ properties: ['keyHash'] })
/** Admin API key table. */
export class AdminApiKeyEntity extends ApiKeyBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  apiKeyId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'key'
  }

}
