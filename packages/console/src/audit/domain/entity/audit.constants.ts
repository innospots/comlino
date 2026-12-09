/**
 * Audit and login-log persistence entities.
 */

import { AdminLoginLogEntity } from './admin-login-log.entity.js'
import { PortalLoginLogEntity } from './portal-login-log.entity.js'
import { PortalOperationLogEntity } from './portal-operation-log.entity.js'
import { SecurityEventEntity } from './security-event.entity.js'
import { AdminOperationLogEntity } from './admin-operation-log.entity.js'

/** All audit entities registered in both realms. */
export const ALL_AUDIT_ENTITIES = [
  AdminOperationLogEntity,
  PortalOperationLogEntity,
  AdminLoginLogEntity,
  PortalLoginLogEntity,
  SecurityEventEntity
]
