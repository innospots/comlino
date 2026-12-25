import { randomUUID } from 'node:crypto'
import type { ExecutionContext, Principal } from '@comlino/base'

/** Trusted system execution context for identity service transactions. */
export function identityServiceContext(applicationId: string, realm: 'admin' | 'portal'): ExecutionContext {
  const principal: Principal = { id: 'system', kind: 'system', purpose: 'identity' }
  return {
    applicationId,
    realm,
    requestId: randomUUID(),
    traceId: randomUUID(),
    executionId: randomUUID(),
    principal,
    actor: principal,
    scope: { type: 'system' },
    locale: 'en-US',
    timezone: 'UTC'
  }
}
