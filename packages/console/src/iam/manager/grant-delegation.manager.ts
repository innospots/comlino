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
import type { RequestContext } from '@comlino/base'
import type { IamService } from '../service/iam.service.js'

/** Refuse to delegate a resource the actor does not hold themselves. */
export async function assertCanDelegate(
  iam: IamService,
  context: RequestContext,
  resourceKeys: ReadonlyArray<string>
): Promise<void> {
  if (resourceKeys.length === 0) return
  const held = await iam.effectiveResourceCodes(context.principal, context.scope)
  const missing = resourceKeys.filter((key) => !held.has(key))
  if (missing.length > 0) {
    throw new AuthorizationError(undefined, { reason: `cannot delegate unheld resources: ${missing.join(', ')}` })
  }
}
