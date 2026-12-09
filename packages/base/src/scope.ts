import { ScopeCodes } from './status.js'
import { ScopeError } from './exception.js'

/**
 * Access position for a request. Scope is not a role and not a security
 * sandbox; it is validated against membership and parent relationships.
 */
export type Scope =
  | { type: 'system' }
  | { type: 'platform' }
  | { type: 'tenant'; tenantId: string }
  | { type: 'organization'; tenantId: string; organizationId: string }
  | { type: 'workspace'; tenantId: string; workspaceId: string }
  | { type: 'project'; tenantId: string; workspaceId: string; projectId: string }

export type ScopeType = Scope['type']

export const SCOPE_TYPES: ReadonlyArray<ScopeType> = [
  'system',
  'platform',
  'tenant',
  'organization',
  'workspace',
  'project'
]

const IDENTIFIER = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/

export function scopeKey(scope: Scope): string {
  switch (scope.type) {
    case 'system':
      return 'system'
    case 'platform':
      return 'platform'
    case 'tenant':
      return `tenant:${scope.tenantId}`
    case 'organization':
      return `organization:${scope.tenantId}:${scope.organizationId}`
    case 'workspace':
      return `workspace:${scope.tenantId}:${scope.workspaceId}`
    case 'project':
      return `project:${scope.tenantId}:${scope.workspaceId}:${scope.projectId}`
  }
}

/**
 * Parse the compact form produced by {@link scopeKey}.
 *
 * Used to read a scope bound to a credential: that value narrows what a holder
 * may select, so it must round-trip exactly and reject anything malformed rather
 * than degrade to a permissive default.
 */
export function parseScopeKey(value: string): Scope {
  const parts = value.split(':')
  const type = parts[0]
  const ids = parts.slice(1)
  const expect = (count: number): void => {
    if (ids.length !== count) {
      throw new ScopeError(ScopeCodes.INVALID_SCOPE, { reason: `invalid scope key ${value}` })
    }
  }
  switch (type) {
    case 'system':
      expect(0)
      return { type: 'system' }
    case 'platform':
      expect(0)
      return { type: 'platform' }
    case 'tenant':
      expect(1)
      return parseScope({ type: 'tenant', tenantId: ids[0] })
    case 'organization':
      expect(2)
      return parseScope({ type: 'organization', tenantId: ids[0], organizationId: ids[1] })
    case 'workspace':
      expect(2)
      return parseScope({ type: 'workspace', tenantId: ids[0], workspaceId: ids[1] })
    case 'project':
      expect(3)
      return parseScope({ type: 'project', tenantId: ids[0], workspaceId: ids[1], projectId: ids[2] })
    default:
      throw new ScopeError(ScopeCodes.INVALID_SCOPE, { reason: `unknown scope key ${value}` })
  }
}

export function tenantIdOf(scope: Scope): string | undefined {
  return 'tenantId' in scope ? scope.tenantId : undefined
}

export function workspaceIdOf(scope: Scope): string | undefined {
  return scope.type === 'workspace' || scope.type === 'project' ? scope.workspaceId : undefined
}

export function projectIdOf(scope: Scope): string | undefined {
  return scope.type === 'project' ? scope.projectId : undefined
}

/** Validate an untrusted scope selector. */
export function parseScope(input: unknown): Scope {
  if (!input || typeof input !== 'object') {
    throw new ScopeError(ScopeCodes.INVALID_SCOPE, { reason: 'object required' })
  }
  const record = input as Record<string, unknown>
  const type = record.type
  if (typeof type !== 'string' || !SCOPE_TYPES.includes(type as ScopeType)) {
    throw new ScopeError(ScopeCodes.INVALID_SCOPE, { reason: 'unknown scope type' })
  }
  const requireId = (name: string): string => {
    const value = record[name]
    if (typeof value !== 'string' || !IDENTIFIER.test(value)) {
      throw new ScopeError(ScopeCodes.INVALID_SCOPE, { reason: `invalid ${name}` })
    }
    return value
  }
  switch (type as ScopeType) {
    case 'system':
      return { type: 'system' }
    case 'platform':
      return { type: 'platform' }
    case 'tenant':
      return { type: 'tenant', tenantId: requireId('tenantId') }
    case 'organization':
      return { type: 'organization', tenantId: requireId('tenantId'), organizationId: requireId('organizationId') }
    case 'workspace':
      return { type: 'workspace', tenantId: requireId('tenantId'), workspaceId: requireId('workspaceId') }
    case 'project':
      return {
        type: 'project',
        tenantId: requireId('tenantId'),
        workspaceId: requireId('workspaceId'),
        projectId: requireId('projectId')
      }
  }
}

/**
 * Does `parent` contain `child`? `system` and `platform` are deployment-wide
 * control positions; for tenant-contained scopes the tenant is a mandatory
 * boundary and scopes in different tenants never contain each other.
 * Special permissions are not inherited automatically; callers must apply
 * their explicit inheritance policy on top of this relationship check.
 */
export function scopeContains(parent: Scope, child: Scope): boolean {
  if (parent.type === 'system') return true
  if (parent.type === 'platform') return child.type !== 'system'
  const tenantId = tenantIdOf(parent)
  if (tenantId === undefined || tenantIdOf(child) !== tenantId) return false
  switch (parent.type) {
    case 'tenant':
      return true
    case 'organization':
      return child.type === 'organization' && child.organizationId === parent.organizationId
    case 'workspace':
      return (
        (child.type === 'workspace' && child.workspaceId === parent.workspaceId) ||
        (child.type === 'project' && child.workspaceId === parent.workspaceId)
      )
    case 'project':
      return child.type === 'project' && child.projectId === parent.projectId
  }
}

/** Sortable depth of a scope, useful for parent/child comparisons. */
export function scopeDepth(scope: Scope): number {
  switch (scope.type) {
    case 'system':
      return 0
    case 'platform':
      return 1
    case 'tenant':
      return 2
    case 'organization':
      return 2
    case 'workspace':
      return 3
    case 'project':
      return 4
  }
}

/** True when both scopes live under the same mandatory tenant boundary. */
export function sameTenant(a: Scope, b: Scope): boolean {
  const left = tenantIdOf(a)
  const right = tenantIdOf(b)
  return left !== undefined && left === right
}

/** Human-readable label for logs and diagnostics (never used for authorization). */
export function describeScope(scope: Scope): string {
  return scopeKey(scope)
}
