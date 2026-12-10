import type { Context } from 'cordis'
import type { IamService } from '@comlino/console'

export * from './operations/component.js'
export * from './operations/service/operations.service.js'
export * from './operations/endpoint/register-operations-endpoints.js'

/**
 * Idempotent bootstrap helper: create the admin super role, grant every
 * Admin-realm resource, and bind the operator at system scope. Called by the
 * controlled bootstrap CLI/example, never automatically in production.
 */
export async function seedAdminSuperRole(
  ctx: Context,
  input: { userId: string; roleCode?: string }
): Promise<{ roleId: string; bindingId: string }> {
  const iam = ctx.get('iam') as IamService
  const contributions = ctx.get('contributions') as
    | { resources: Array<{ code: string; targets: string[] }> }
    | undefined
  if (!contributions) throw new Error('Admin bootstrap requires frozen contributions')
  const roleCode = input.roleCode ?? 'super-admin'
  const existing = (await iam.listRoles()).find((role) => role.code === roleCode)
  const roleId = existing?.id ?? (await iam.createRole({ code: roleCode, name: 'Super Admin', system: true })).id
  if (existing && existing.status !== 'ACTIVE') await iam.updateRole(roleId, { status: 'ACTIVE' })
  await iam.setGrants(
    roleId,
    contributions.resources
      .filter((resource) => resource.targets.includes('admin'))
      .map((resource) => ({ resourceKey: resource.code }))
  )
  const binding = await iam.createBinding({
    roleId,
    subjectType: 'user',
    subjectId: input.userId,
    scope: { type: 'system' }
  })
  return { roleId, bindingId: binding.id }
}
