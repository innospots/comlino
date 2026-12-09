/**
 * Organization persistence entity set.
 */
import { OrganizationEntity } from './organization.entity.js'
import { OrganizationMemberEntity } from './organization-member.entity.js'

/** All organization persistence entities, for schema registration. */
export const ORGANIZATION_ENTITIES = [OrganizationEntity, OrganizationMemberEntity]
