/**
 * Tenant owner IAM initializer.
 *
 * Creates the per-tenant owner role, grants all portal resources except operations,
 * and binds the owner membership inside the tenant creation transaction.
 */
import { MEMBER_RESOURCES, DEFAULT_MEMBER_ROLE } from '../domain/constant/tenant.constants.js'
import type { EntityManager } from '@mikro-orm/core'
import type { ContributionSnapshot } from '@comlino/core/runtime'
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
  entities: IamEntitySet
): TenantInitializer {
  const { role: PortalRoleEntity, roleBinding: PortalRoleBindingEntity, grant: PermissionGrantEntity } = entities
  return {
    required: async (em: EntityManager, input) => {
      let role = await em.findOne(PortalRoleEntity, {
        applicationId,
        tenantId: input.tenantId,
        code: 'owner'
      } as never)
      if (!role) {
        role = em.create(PortalRoleEntity, {
          applicationId,
          tenantId: input.tenantId,
          code: 'owner',
          name: 'Owner',
          description: 'Tenant owner (generated)',
          status: 'ACTIVE',
          system: true
        } as never)
        em.persist(role)
      }
      for (const resource of snapshot.resources) {
        if (!resource.targets.includes('portal')) continue
        if (resource.code.startsWith('operations.')) continue
        const existing = await em.findOne(PermissionGrantEntity, {
          applicationId,
          realm: 'portal',
          roleId: role.roleId,
          resourceKey: resource.code
        } as never)
        if (existing) continue
        em.persist(
          em.create(PermissionGrantEntity, {
            applicationId,
            realm: 'portal',
            roleId: role.roleId,
            resourceKey: resource.code,
            effect: 'ALLOW'
          } as never)
        )
      }
      await ensureMemberRole(em, snapshot, applicationId, input.tenantId, entities)
      const membership = await em.findOne(MembershipEntity, {
        tenantId: input.tenantId,
        userId: input.ownerUserId
      } as never)
      if (!membership) throw new Error('Owner membership was not created')
      const binding = await em.findOne(PortalRoleBindingEntity, {
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: membership.membershipId
      } as never)
      if (!binding) {
        em.persist(
          em.create(PortalRoleBindingEntity, {
            applicationId,
            roleId: role.roleId,
            subjectType: 'membership',
            subjectId: membership.membershipId,
            scopeType: 'tenant',
            tenantId: input.tenantId,
            status: 'ACTIVE'
          } as never)
        )
      }
    },
    /**
     * Bind a membership that just accepted an invitation.
     *
     * `roleTemplateRef` is a role *code* inside this tenant; it cannot name a role
     * of another tenant because the lookup is always tenant-scoped. An unknown code
     * falls back to `member` rather than leaving the person with no permissions.
     */
    memberJoined: async (em, input) => {
      await ensureMemberRole(em, snapshot, applicationId, input.tenantId, entities)
      const requested = input.roleTemplateRef?.trim()
      const role =
        (requested
          ? await em.findOne(PortalRoleEntity, {
              applicationId,
              tenantId: input.tenantId,
              code: requested,
              status: 'ACTIVE'
            } as never)
          : null) ??
        (await em.findOne(PortalRoleEntity, {
          applicationId,
          tenantId: input.tenantId,
          code: DEFAULT_MEMBER_ROLE
        } as never))
      if (!role) return
      const binding = await em.findOne(PortalRoleBindingEntity, {
        applicationId,
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: input.membershipId
      } as never)
      if (binding) {
        if (binding.status !== 'ACTIVE') binding.status = 'ACTIVE'
        return
      }
      em.persist(
        em.create(PortalRoleBindingEntity, {
          applicationId,
          roleId: role.roleId,
          subjectType: 'membership',
          subjectId: input.membershipId,
          scopeType: 'tenant',
          tenantId: input.tenantId,
          status: 'ACTIVE'
        } as never)
      )
    },
    transferOwner: async (em, input) => {
      const role = await em.findOne(PortalRoleEntity, {
        applicationId,
        tenantId: input.tenantId,
        code: 'owner'
      } as never)
      if (!role) throw new Error('Owner role is missing')
      if (input.oldOwnerMembershipId) {
        const previous = await em.findOne(PortalRoleBindingEntity, {
          applicationId,
          roleId: role.roleId,
          subjectType: 'membership',
          subjectId: input.oldOwnerMembershipId
        } as never)
        if (previous) previous.status = 'REVOKED'
      }
      const binding = await em.findOne(PortalRoleBindingEntity, {
        applicationId,
        roleId: role.roleId,
        subjectType: 'membership',
        subjectId: input.newOwnerMembershipId
      } as never)
      if (binding) {
        binding.status = 'ACTIVE'
      } else {
        em.persist(
          em.create(PortalRoleBindingEntity, {
            applicationId,
            roleId: role.roleId,
            subjectType: 'membership',
            subjectId: input.newOwnerMembershipId,
            scopeType: 'tenant',
            tenantId: input.tenantId,
            status: 'ACTIVE'
          } as never)
        )
      }
    }
  }
}

/**
 * Create the tenant's `member` role with the baseline grants, idempotently.
 *
 * Only resources that exist in the snapshot for the portal realm are granted, so a
 * deployment that ships fewer features simply gets a smaller role.
 */
async function ensureMemberRole(
  em: EntityManager,
  snapshot: ContributionSnapshot,
  applicationId: string,
  tenantId: string,
  { role: PortalRoleEntity, grant: PermissionGrantEntity }: IamEntitySet
): Promise<void> {
  let role = await em.findOne(PortalRoleEntity, { applicationId, tenantId, code: DEFAULT_MEMBER_ROLE } as never)
  if (!role) {
    role = em.create(PortalRoleEntity, {
      applicationId,
      tenantId,
      code: DEFAULT_MEMBER_ROLE,
      name: 'Member',
      description: 'Tenant member (generated)',
      status: 'ACTIVE',
      system: true
    } as never)
    em.persist(role)
  }
  const available = new Set(
    snapshot.resources.filter((resource) => resource.targets.includes('portal')).map((resource) => resource.code)
  )
  for (const code of MEMBER_RESOURCES) {
    if (!available.has(code)) continue
    const existing = await em.findOne(PermissionGrantEntity, {
      applicationId,
      realm: 'portal',
      roleId: role.roleId,
      resourceKey: code
    } as never)
    if (existing) continue
    em.persist(
      em.create(PermissionGrantEntity, {
        applicationId,
        realm: 'portal',
        roleId: role.roleId,
        resourceKey: code,
        effect: 'ALLOW'
      } as never)
    )
  }
}

export { DEFAULT_MEMBER_ROLE } from '../domain/constant/tenant.constants.js'
