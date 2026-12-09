/**
 * Audit and login-log persistence entities.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { OperationLogBase } from './operation-log.entity.js'

@Entity({ tableName: 'adm_operation_log' })
@Unique({ properties: ['eventId'] })
/** Admin operation audit table. */
export class AdminOperationLogEntity extends OperationLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  operationLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'opl'
  }

}
