/**
 * Tenant owner IAM initializer.
 *
 * Creates the per-tenant owner role, grants all portal resources except operations,
 * and binds the owner membership inside the tenant creation transaction.
 */
import type { EntityManager } from '@mikro-orm/core'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import {
  PermissionGrantEntity,
  PortalRoleBindingEntity,
  PortalRoleEntity
} from '../../iam/domain/entity/index.js'
import { MembershipEntity } from '../domain/entity/index.js'
import type { TenantInitializer } from './tenant.service.js'

/**
 * Required tenant initializer: create the per-tenant owner role, grant every
 * Portal resource, and bind the owner membership. Runs inside the tenant
 * creation transaction; idempotent for retries.
 */
export function createOwnerInitializer(
  snapshot: ContributionSnapshot,
  applicationId: string
): TenantInitializer {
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
