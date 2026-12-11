/**
 * Tenant owner IAM initializer.
 *
 * Creates the per-tenant owner role, grants all portal resources except operations,
 * and binds the owner membership inside the tenant creation transaction.
 */
import { MEMBER_RESOURCES, DEFAULT_MEMBER_ROLE } from '../domain/constant/tenant.constants.js'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import type { IamEntitySet } from '../../iam/domain/types/index.js'
import { MembershipEntity } from '../domain/entity/index.js'
import type { TenantInitializer } from './tenant.service.js'

/**
 * Required tenant initializer: create the per-tenant owner role, grant every
 * Portal resource, and bind the owner membership. Runs inside the tenant
 * creation transaction; idempotent for retries.
 *
 * It also creates the default `member` role, so accepting an invitation can bind
 * the newcomer to something. Without it a freshly invited member joined with an
 * active membership and *zero* permissions: every page and menu disappeared and
 * there was no way to grant them from the UI.
 */
export function createOwnerInitializer(
  snapshot: ContributionSnapshot,
  applicationId: string,
  entities: IamEntitySet,
  db: DatabaseService
): TenantInitializer {
  const { role: PortalRoleEntity, roleBinding: PortalRoleBindingEntity, grant: PermissionGrantEntity } = entities
  const roles: BoundaryRepository<InstanceType<typeof PortalRoleEntity>> = db.boundaryRepository(PortalRoleEntity, { applicationId })
  const bindings: BoundaryRepository<InstanceType<typeof PortalRoleBindingEntity>> = db.boundaryRepository(PortalRoleBindingEntity, { applicationId })
  const grants: BoundaryRepository<InstanceType<typeof PermissionGrantEntity>> = db.boundaryRepository(PermissionGrantEntity, { applicationId })
  const memberships: BoundaryRepository<MembershipEntity> = db.boundaryRepository(MembershipEntity, {})

  const ensureMemberRole = async (tenantId: string): Promise<void> => {
    let role = await roles.findOne({ tenantId, code: DEFAULT_MEMBER_ROLE })
    if (!role) {
      role = await roles.create({
        tenantId,
        code: DEFAULT_MEMBER_ROLE,
        name: 'Member',
        description: 'Tenant member (generated)',
        status: 'ACTIVE',
        system: true
      })
    }
    const available = new Set(
      snapshot.resources.filter((resource) => resource.targets.includes('portal')).map((resource) => resource.code)
    )
    for (const code of MEMBER_RESOURCES) {
      if (!available.has(code)) continue
      const existing = await grants.findOne({ realm: 'portal', roleId: role.roleId, resourceKey: code })
      if (existing) continue
      await grants.create({
        realm: 'portal',
        roleId: role.roleId,
        resourceKey: code,
        effect: 'ALLOW'
      })
    }
  }

  return {
    required: async (_context, input) => {
      let role = await roles.findOne({ tenantId: input.tenantId, code: 'owner' })
      if (!role) {
        role = await roles.create({
          tenantId: input.tenantId,
          code: 'owner',
          name: 'Owner',
          description: 'Tenant owner (generated)',
          status: 'ACTIVE',
          system: true
        })
      }
      for (const resource of snapshot.resources) {
        if (!resource.targets.includes('portal')) continue
        if (resource.code.startsWith('operations.')) continue
        const existing = await grants.findOne({ realm: 'portal', roleId: role.roleId, resourceKey: resource.code })
        if (existing) continue
        await grants.create({ realm: 'portal', roleId: role.roleId, resourceKey: resource.code, effect: 'ALLOW' })
      }
      await ensureMemberRole(input.tenantId)
      const membership = await memberships.findOne({ tenantId: input.tenantId, userId: input.ownerUserId })
      if (!membership) throw new Error('Owner membership was not created')
      const binding = await bindings.findOne({
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: membership.membershipId
      })
      if (!binding) {
        await bindings.create({
          roleId: role.roleId,
          subjectType: 'membership',
          subjectId: membership.membershipId,
          scopeType: 'tenant',
          tenantId: input.tenantId,
          status: 'ACTIVE'
        })
      }
    },
    /**
     * Bind a membership that just accepted an invitation.
     *
     * `roleTemplateRef` is a role *code* inside this tenant; it cannot name a role
     * of another tenant because the lookup is always tenant-scoped. An unknown code
     * falls back to `member` rather than leaving the person with no permissions.
     */
    memberJoined: async (_context, input) => {
      await ensureMemberRole(input.tenantId)
      const requested = input.roleTemplateRef?.trim()
      let role = requested
        ? await roles.findOne({ tenantId: input.tenantId, code: requested, status: 'ACTIVE' })
        : null
      role ??= await roles.findOne({ tenantId: input.tenantId, code: DEFAULT_MEMBER_ROLE })
      if (!role) return
      const binding = await bindings.findOne({
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: input.membershipId
      })
      if (binding) {
        if (binding.status !== 'ACTIVE') {
          await bindings.nativeUpdate({ roleBindingId: binding.roleBindingId }, { status: 'ACTIVE' })
        }
        return
      }
      await bindings.create({
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: input.membershipId,
        scopeType: 'tenant',
        tenantId: input.tenantId,
        status: 'ACTIVE'
      })
    },
    transferOwner: async (_context, input) => {
      const role = await roles.findOne({ tenantId: input.tenantId, code: 'owner' })
      if (!role) throw new Error('Owner role is missing')
      if (input.oldOwnerMembershipId) {
        const previous = await bindings.findOne({
          roleId: role.roleId,
          subjectType: 'membership',
          subjectId: input.oldOwnerMembershipId
        })
        if (previous) {
          await bindings.nativeUpdate({ roleBindingId: previous.roleBindingId }, { status: 'REVOKED' })
        }
      }
      const binding = await bindings.findOne({
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: input.newOwnerMembershipId
      })
      if (binding) {
        await bindings.nativeUpdate({ roleBindingId: binding.roleBindingId }, { status: 'ACTIVE' })
      } else {
        await bindings.create({
          roleId: role.roleId,
          subjectType: 'membership',
          subjectId: input.newOwnerMembershipId,
          scopeType: 'tenant',
          tenantId: input.tenantId,
          status: 'ACTIVE'
        })
      }
    }
  }
}

export { DEFAULT_MEMBER_ROLE } from '../domain/constant/tenant.constants.js'
