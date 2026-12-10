import { performance } from 'node:perf_hooks'
import { normalizeError, type AuthorizationContext, type RequestContext } from '@comlino/base'
import type { LoggingService } from '@comlino/core/logging'
import type { RouteDefinition } from '../api/index.js'
import { captureAuditFields, resolveAuditTarget, type AuditPort } from '../observability/index.js'
import type { RequestState } from './request-state.js'

export async function recordAuditSuccess(
  audit: AuditPort,
  logging: LoggingService,
  route: RouteDefinition,
  state: RequestState,
  context: RequestContext,
  authorization: AuthorizationContext | undefined,
  durationMs: number,
  request: { params?: unknown; body?: unknown; query?: unknown }
): Promise<void> {
  if (!route.audit) return
  try {
    await audit.record({
      route,
      declaration: route.audit,
      context,
      authorization,
      success: true,
      code: 'OK',
      durationMs,
      targetId: resolveAuditTarget(route.audit, request),
      detail: captureAuditFields(route.audit, request),
      requestId: state.requestId,
      traceId: state.traceId
    })
  } catch (error) {
    // The handler already ran: its writes are committed. Answering 500 here
    // would invite the client to retry a *successful* mutation, so only a
    // `critical` declaration may fail the request; anything else is logged and
    // the caller still learns the truth.
    if (route.audit.critical) throw error
    logging
      .get('http.audit')
      .error({ error: (error as Error).message, action: route.audit.action }, 'audit write failed')
  }
}

export async function recordAuditFailure(
  audit: AuditPort,
  logging: LoggingService,
  route: RouteDefinition,
  state: RequestState,
  error: unknown,
  context: RequestContext | undefined,
  request: { params?: unknown; body?: unknown; query?: unknown } = {}
): Promise<void> {
  if (!route.audit || !route.audit.recordFailure) return
  if (!context) return
  const normalized = normalizeError(error)
  try {
    await audit.record({
      route,
      declaration: route.audit,
      context,
      success: false,
      code: normalized.status.code,
      durationMs: Math.round((performance.now() - state.startedAt) * 100) / 100,
      targetId: resolveAuditTarget(route.audit, request),
      detail: captureAuditFields(route.audit, request),
      requestId: state.requestId,
      traceId: state.traceId
    })
  } catch (auditError) {
    if (route.audit.critical) throw auditError
    logging.get('http.audit').error({ error: (auditError as Error).message }, 'audit write failed')
  }
}
