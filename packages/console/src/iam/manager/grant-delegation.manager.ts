/**
 * Delegation policy for role grants.
 *
 * `iam.role:grant` only proves "may edit grants". Without this check an operator
 * could grant any resource in the catalog to a role they hold — the privilege
 * escalation the design forbids ("禁止角色管理者授予自身不拥有且不可委派的资源").
 *
 * The actor's effective set comes from the same engine that authorizes requests,
 * so the rule matches what they can actually use.
 */
import { AuthorizationError } from '@comlino/base'
import type { FieldAccess, RequestContext } from '@comlino/base'
import type { IamService } from '../service/iam.service.js'

/** Refuse to delegate a resource the actor does not hold themselves. */
export async function assertCanDelegate(
  iam: IamService,
  context: RequestContext,
  requested: ReadonlyArray<string | { resourceKey: string; fieldPolicy?: Record<string, FieldAccess> }>
): Promise<void> {
  const resourceKeys = requested.map((item) => typeof item === 'string' ? item : item.resourceKey)
  if (resourceKeys.length === 0) return
  const scopeType = context.scope.type
  if (scopeType === 'none') throw new AuthorizationError(undefined, { reason: 'data scope required' })
  const held = await iam.effectiveResourceCodes(context.principal, context.scope)
  const missing = resourceKeys.filter((key) => !held.has(key))
  if (missing.length > 0) {
    throw new AuthorizationError(undefined, { reason: `cannot delegate unheld resources: ${missing.join(', ')}` })
  }
  const rank = { read: 0, mask: 1, omit: 2 } as const
  for (const item of requested) {
    const resource = typeof item === 'string' ? item : item.resourceKey
    const policy = typeof item === 'string' ? undefined : item.fieldPolicy
    const decision = await iam.authorize({ context, resource, requiredScope: scopeType })
    for (const [field, access] of Object.entries(decision.fields)) {
      if (rank[policy?.[field] ?? 'read'] < rank[access]) {
        throw new AuthorizationError(undefined, { reason: `cannot weaken field restriction on ${resource}` })
      }
    }
  }
}
