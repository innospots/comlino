/**
 * Audit and login-log persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { LoginLogBase } from '@comlino/console'

@Entity({ tableName: 'adm_login_log' })
@Unique({ properties: ['eventId'] })
/** Admin login audit table. */
export class AdminLoginLogEntity extends LoginLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  loginLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'lgl'
  }

}
