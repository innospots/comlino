/**
 * Tenant, membership and invitation persistence entities.
 */

import { InvitationEntity } from '../entity/invitation.entity.js'
import { TenantRecord } from '../entity/tenant-record.entity.js'
import { MembershipEntity } from '../entity/membership.entity.js'
import { TenantProfileEntity } from '../entity/tenant-profile.entity.js'

/** All tenant persistence entities. */
export const TENANT_ENTITIES = [TenantRecord, MembershipEntity, InvitationEntity, TenantProfileEntity]
