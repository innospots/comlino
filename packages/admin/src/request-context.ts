import { ADMIN_RESOURCE_ALIASES } from './resources.js'
/**
 * Request helpers shared by Console endpoint adapters.
 *
 * These are transport concerns (which tenant the request selected, how to read a
 * session token) — never domain rules. Domain validation stays in services.
 */
import { AuthorizationError, NotFoundError, type AuthorizationContext, type RequestContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'
import {
  headerValue,
  parseCookieHeader,
  resolveCookieNames,
  type CookieNameOverrides
} from '@comlino/service/context'

/** Authorization context; a resource route without one is a wiring bug. */
export function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  const authorization = request.authorization
  const resource = authorization.resource.replace(/^admin\./, '')
  // Console repositories authorize against their logical operation identifier.
  return ADMIN_RESOURCE_ALIASES.get(resource) === authorization.resource
    ? Object.freeze({ ...authorization, resource })
    : authorization
}

/** Tenant selected by the request scope, if any. */
export function tenantOf(context: RequestContext): string | undefined {
  return 'tenantId' in context.scope ? context.scope.tenantId : undefined
}

/** Query object as a plain record. */
export function queryOf(request: RouteRequest): Record<string, unknown> {
  return (request.query ?? {}) as Record<string, unknown>
}

/** Bearer token, or the configured session cookie value set at login. */
export function sessionTokenOf(
  headers: Record<string, string | string[] | undefined>,
  cookieNames?: CookieNameOverrides
): string | undefined {
  const authorization = headerValue(headers, 'authorization')
  const bearer = authorization?.replace(/^Bearer\s+/i, '')
  if (bearer) return bearer
  const names = resolveCookieNames(cookieNames)
  return parseCookieHeader(headerValue(headers, 'cookie'))[names.session]
}

/** Reject tenant mutations without a selected tenant or with a mismatched id. */
export function assertTenant(context: RequestContext, id: string): string {
  const selected = tenantOf(context)
  if (!selected || selected !== id) throw new NotFoundError()
  return id
}

/** Require a selected tenant for tenant-internal collections. */
export function requireTenant(context: RequestContext): string {
  const tenant = tenantOf(context)
  if (!tenant) throw new NotFoundError()
  return tenant
}

/** Ensure the workspace path agrees with the selected scope. */
export function assertWorkspace(context: RequestContext, id: string): string {
  const { scope } = context
  if (!('workspaceId' in scope) || scope.workspaceId !== id) throw new NotFoundError()
  return id
}
