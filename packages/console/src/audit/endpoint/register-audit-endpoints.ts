import type { ApiRegistry } from '@comlino/service'
import type { AuditService } from '../service/audit.service.js'
import { registerListOperationLogEndpoint } from './list-operation-log.endpoint.js'
import { registerListLoginLogEndpoint } from './list-login-log.endpoint.js'
import { registerExportOperationLogEndpoint } from './export-operation-log.endpoint.js'

/** Registers every `audit` route. Components call only this aggregator. */
export function registerAuditEndpoints(api: ApiRegistry, audit: AuditService): void {
  registerListOperationLogEndpoint(api, audit)
  registerListLoginLogEndpoint(api, audit)
  registerExportOperationLogEndpoint(api, audit)
}
