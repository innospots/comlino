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
import { OperationLogBase } from './operation-log.entity.js'

@Entity({ tableName: 'ptl_operation_log' })
@Unique({ properties: ['eventId'] })
/** Portal operation audit table shared with controlled Admin operations readers. */
export class PortalOperationLogEntity extends OperationLogBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  operationLogId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'opl'
  }
}
