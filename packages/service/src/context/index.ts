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
import { PROJECT_COOKIE, TENANT_COOKIE, WORKSPACE_COOKIE, parseCookieHeader } from './scope-cookies.js'

/**
 * Untrusted scope selector inputs.
 *
 * The active scope is normally carried in cookies, so a selection survives
 * navigation and never appears in the URL. Headers stay supported for
 * programmatic callers (service tokens, CI, tests) and take precedence: an
 * explicit per-request selector is a deliberate narrowing, while the cookie is the
 * session default.
 */
export interface ScopeSelectorInput {
  /** `cookie` header; the selected scope cookies live here. */
  cookieHeader?: string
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

/** Identifier shape an id must satisfy to appear in a scope (`parseScope` rule). */
const SCOPE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/

/**
 * A cookie value is only usable as an id when it looks like one.
 *
 * Cookies are ambient: they may be left over from another deployment, edited by
 * the user, or written by a browser extension. Rejecting the whole request would
 * be a self-inflicted outage — `/api/sitemap` and `/api/auth/logout` would both
 * fail, so the page could neither render nor clear the bad cookie. A malformed
 * cookie is therefore treated as *absent*: the request falls back to a narrower
 * or empty selection, which authorization then handles as usual.
 *
 * Header selectors keep the strict behavior: those come from a programmatic
 * caller that can be told it made a mistake.
 */
function usableCookieId(value: string | undefined): string | undefined {
  return value !== undefined && SCOPE_ID.test(value) ? value : undefined
}

/**
 * Parse a scope selector. Clients may select a scope they can access, but the
 * authorization service re-validates membership, parent relationships and role
 * bindings. The selector itself is never trusted.
 *
 * Resolution order, most specific first:
 * 1. an explicit `x-comlino-scope` header (programmatic callers);
 * 2. per-id selector headers (`x-comlino-tenant`, …);
 * 3. the selected-scope cookies written by the switch endpoint;
 * 4. a read-only query fallback;
 * 5. `system`.
 *
 * A malformed header/query is rejected with `SCOPE.INVALID_SCOPE`; a malformed
 * cookie is skipped (see {@link usableCookieId}).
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
  // Cookies are the normal path: the switch endpoint writes them, and the client
  // never has to attach a selector to each request.
  const cookies = parseCookieHeader(input.cookieHeader)
  const fromCookie = (name: string): string | undefined => {
    const value = cookies[name]
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
  }
  const tenantId =
    input.tenantHeader ??
    usableCookieId(fromCookie(TENANT_COOKIE)) ??
    (typeof input.query?.tenantId === 'string' ? input.query.tenantId : undefined)
  const workspaceId =
    input.workspaceHeader ??
    usableCookieId(fromCookie(WORKSPACE_COOKIE)) ??
    (typeof input.query?.workspaceId === 'string' ? input.query.workspaceId : undefined)
  const projectId =
    input.projectHeader ??
    usableCookieId(fromCookie(PROJECT_COOKIE)) ??
    (typeof input.query?.projectId === 'string' ? input.query.projectId : undefined)
  if (projectId && workspaceId && tenantId) return parseScope({ type: 'project', tenantId, workspaceId, projectId })
  // A project id without a workspace cannot form a scope; ignore it rather than
  // fail the request, since the tenant/workspace pair is still usable.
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

export * from './scope-cookies.js'
export * from './session-cookies.js'
