/**
 * Request context, request/trace id and scope selector helpers.
 *
 * Scope selectors are untrusted client input; the authorization service revalidates
 * membership and parent relationships. Request ids are generated unless an incoming
 * value matches the strict pattern.
 */
import { randomUUID } from 'node:crypto'
import {
  CommonCodes,
  ScopeCodes,
  ScopeError,
  ValidationError,
  parseScope,
  validateTimezone,
  type Principal,
  type Realm,
  type Scope
} from '@comlino/base'
import type { RequestContext } from '@comlino/base'

/** Untrusted scope selector inputs from headers/query. */
export interface ScopeSelectorInput {
  /** `x-comlino-scope` JSON or compact `tenant:t1` value. */
  scopeHeader?: string
  tenantHeader?: string
  workspaceHeader?: string
  projectHeader?: string
  /** Optional query fallback, only used for explicit read-only selectors. */
  query?: Record<string, unknown>
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_.:-]{8,128}$/

/**
 * Request ids are trusted only when they match a strict pattern; otherwise the
 * framework generates one. Correlation ids are separate and never trusted as
 * security material.
 */
export function resolveRequestId(incoming?: string, generate = randomUUID): string {
  if (incoming && REQUEST_ID_PATTERN.test(incoming)) return incoming
  return generate()
}

/** Resolve a trace id or generate a new one. */
export function resolveTraceId(incoming?: string, generate = randomUUID): string {
  if (incoming && REQUEST_ID_PATTERN.test(incoming)) return incoming
  return generate()
}

/**
 * Parse a scope selector. Clients may select a scope they can access, but the
 * authorization service re-validates membership, parent relationships and
 * role bindings. The selector itself is never trusted.
 */
export function parseScopeSelector(input: ScopeSelectorInput): Scope {
  if (input.scopeHeader) {
    const value = input.scopeHeader.trim()
    try {
      const parsed = value.startsWith('{') ? JSON.parse(value) : parseCompactScope(value)
      return parseScope(parsed)
    } catch (error) {
      throw new ScopeError(ScopeCodes.INVALID_SCOPE, {
        reason: error instanceof Error ? error.message : 'invalid scope selector'
      })
    }
  }
  const tenantId = input.tenantHeader ?? (typeof input.query?.tenantId === 'string' ? input.query.tenantId : undefined)
  const workspaceId =
    input.workspaceHeader ?? (typeof input.query?.workspaceId === 'string' ? input.query.workspaceId : undefined)
  const projectId = input.projectHeader ?? (typeof input.query?.projectId === 'string' ? input.query.projectId : undefined)
  if (projectId && workspaceId && tenantId) return parseScope({ type: 'project', tenantId, workspaceId, projectId })
  if (workspaceId && tenantId) return parseScope({ type: 'workspace', tenantId, workspaceId })
  if (tenantId) return parseScope({ type: 'tenant', tenantId })
  return { type: 'system' }
}

function parseCompactScope(value: string): unknown {
  const [type, ...rest] = value.split(':')
  switch (type) {
    case 'system':
      if (rest.length !== 0) throw new Error('Invalid system scope selector')
      return { type: 'system' }
    case 'platform':
      if (rest.length !== 0) throw new Error('Invalid platform scope selector')
      return { type: 'platform' }
    case 'tenant':
      if (rest.length !== 1) throw new Error('Invalid tenant scope selector')
      return { type: 'tenant', tenantId: rest[0] }
    case 'organization':
      if (rest.length !== 2) throw new Error('Invalid organization scope selector')
      return { type: 'organization', tenantId: rest[0], organizationId: rest[1] }
    case 'workspace':
      if (rest.length !== 2) throw new Error('Invalid workspace scope selector')
      return { type: 'workspace', tenantId: rest[0], workspaceId: rest[1] }
    case 'project':
      if (rest.length !== 3) throw new Error('Invalid project scope selector')
      return { type: 'project', tenantId: rest[0], workspaceId: rest[1], projectId: rest[2] }
    default:
      throw new Error('Unknown scope selector')
  }
}

/** Read the first value of a request header safely. */
export function headerValue(headers: Record<string, string | string[] | undefined>, name: string): string | undefined {
  const value = headers[name] ?? headers[name.toLowerCase()]
  return Array.isArray(value) ? value[0] : value
}

/** Inputs for a validated request context. */
export interface CreateRequestContextInput {
  applicationId: string
  realm: Realm
  principal: Principal
  scope: Scope
  locale: string
  timezone?: string
  requestId?: string
  traceId?: string
  ip?: string
  userAgent?: string
}

/** Build a validated request context from trusted pieces. */
export function createRequestContext(input: CreateRequestContextInput): RequestContext {
  let timezone: string
  try {
    timezone = validateTimezone(input.timezone)
  } catch {
    throw new ValidationError(
      [{ field: 'timezone', code: 'INVALID_TIMEZONE', message: 'timezone must be a valid IANA timezone' }],
      CommonCodes.INVALID_ARGUMENT
    )
  }
  return Object.freeze({
    applicationId: input.applicationId,
    realm: input.realm,
    requestId: input.requestId ?? randomUUID(),
    traceId: input.traceId ?? randomUUID(),
    principal: Object.freeze({ ...input.principal }),
    scope: Object.freeze({ ...input.scope }),
    locale: input.locale,
    timezone,
    ip: input.ip,
    userAgent: input.userAgent
  })
}
