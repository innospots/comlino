/**
 * Tenant, membership and invitation persistence entities.
 */

import { InvitationEntity } from './invitation.entity.js'
import { TenantRecord } from './tenant-record.entity.js'
import { MembershipEntity } from './membership.entity.js'
import { TenantProfileEntity } from './tenant-profile.entity.js'

/** All tenant persistence entities. */
export const TENANT_ENTITIES = [TenantRecord, MembershipEntity, InvitationEntity, TenantProfileEntity]
