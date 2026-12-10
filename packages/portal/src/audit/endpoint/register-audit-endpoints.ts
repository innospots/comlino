import type { ApiRegistry } from '@comlino/service'
import type { AuditService } from '@comlino/console'
import { registerListOperationLogEndpoint } from './list-operation-log.endpoint.js'

/** Registers every `audit` route. Components call only this aggregator. */
export function registerAuditEndpoints(api: ApiRegistry, audit: AuditService): void {
  registerListOperationLogEndpoint(api, audit)
}
