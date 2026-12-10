/**
 * HTTP audit and access-log contracts.
 *
 * Technical access logs are separate from business audit. Audit records carry actor,
 * scope, target, result, request/trace ids and duration; no request body is recorded
 * by default.
 */
import type { AuthorizationContext, Principal, RequestContext } from '@comlino/base'
import type { AuditDeclaration, RouteDefinition } from '../api/index.js'

/** Outcome audit record produced by the HTTP adapter. */
export interface AuditRecordInput {
  route: RouteDefinition
  declaration: AuditDeclaration
  context: RequestContext
  authorization?: AuthorizationContext
  success: boolean
  code: string
  durationMs: number
  targetId?: string
  requestId: string
  traceId: string
  detail?: Readonly<Record<string, unknown>>
}

/**
 * Audit port. Console persists critical audit in the business transaction;
 * the HTTP adapter records only the outcome/access layer here.
 */
export interface AuditPort {
  record(input: AuditRecordInput): Promise<void>
}

/** No-op audit for minimal apps; production presets install Console audit. */
export class NoopAuditPort implements AuditPort {
  async record(): Promise<void> {}
}

/** Resolve `params.id`, `body.id` or a literal target id for audit records. */
export function resolveAuditTarget(declaration: AuditDeclaration, request: {
  params?: unknown
  body?: unknown
  query?: unknown
}): string | undefined {
  if (!declaration.targetId) return undefined
  const expression = declaration.targetId
  if (!expression.includes('.')) return expression
  const [root, ...path] = expression.split('.')
  let current: unknown = request[root as 'params' | 'body' | 'query']
  for (const segment of path) {
    if (current && typeof current === 'object') current = (current as Record<string, unknown>)[segment]
    else return undefined
  }
  return current === undefined || current === null ? undefined : String(current)
}

/** Capture only explicitly whitelisted audit fields from request data. */
export function captureAuditFields(
  declaration: AuditDeclaration,
  request: { params?: unknown; body?: unknown; query?: unknown }
): Record<string, unknown> | undefined {
  if (!declaration.captureFields || declaration.captureFields.length === 0) return undefined
  const result: Record<string, unknown> = {}
  for (const expression of declaration.captureFields) {
    const [root, ...path] = expression.split('.')
    let current: unknown
    if (path.length === 0) {
      current = readPath(request.body, [root!])
      if (current === undefined) current = readPath(request.params, [root!])
      if (current === undefined) current = readPath(request.query, [root!])
    } else {
      current = readPath(request[root as 'params' | 'body' | 'query'], path)
    }
    if (current !== undefined) result[expression] = current
  }
  return Object.keys(result).length > 0 ? result : undefined
}

function readPath(value: unknown, path: string[]): unknown {
  let current = value
  for (const segment of path) {
    if (!current || typeof current !== 'object') return undefined
    current = (current as Record<string, unknown>)[segment]
  }
  return current
}

/** Structured access-log fields; route template only. */
export interface AccessLogInput {
  method: string
  path: string
  status: number
  code: string
  durationMs: number
  requestId: string
  principal?: Principal
  tenantId?: string
}

/** Structured access log entry; route templates only, no query/body. */
export function accessLogEntry(input: AccessLogInput): Record<string, unknown> {
  return {
    method: input.method,
    route: input.path,
    status: input.status,
    code: input.code,
    durationMs: input.durationMs,
    requestId: input.requestId,
    userId: input.principal?.id,
    tenantId: input.tenantId
  }
}
