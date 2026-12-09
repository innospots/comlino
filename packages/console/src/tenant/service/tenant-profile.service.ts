/**
 * Tenant profile service.
 *
 * A profile is optional 1:1 metadata attached to any Tenant type. It is not a
 * scope and never participates in authorization. Organization/enterprise legal
 * fields are nullable; personal/team profiles can use the common fields.
 */
import { NotFoundError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { TenantProfileEntity, TenantRecord } from '../domain/entity/index.js'

/** Profile fields accepted from callers. */
export interface TenantProfileInput {
  displayName?: string
  avatar?: string
  description?: string
  contactName?: string
  contactEmail?: string
  locale?: string
  timezone?: string
  legalName?: string
  registrationNo?: string
  industry?: string
  address?: string
  metadata?: Record<string, unknown>
}

/** Safe tenant profile view. */
export interface TenantProfileView extends TenantProfileInput {
  id: string
  tenantId: string
  tenantType: string
}

/** Read/write tenant profile metadata. */
export class TenantProfileService {
  constructor(private readonly options: { applicationId: string; db: DatabaseService }) {}

  /** Read a profile; a missing profile is not an error. */
  async get(tenantId: string): Promise<TenantProfileView | undefined> {
    return this.options.db.withEntityManager(async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId, applicationId: this.options.applicationId } as never)
      if (!tenant) throw new NotFoundError()
      const profile = await em.findOne(TenantProfileEntity, { tenantId } as never)
      return profile ? this.toView(profile, tenant.type) : undefined
    })
  }

  /** Create the profile only when missing; existing values are never overwritten. */
  async ensure(tenantId: string, input: TenantProfileInput = {}): Promise<TenantProfileView> {
    const existing = await this.get(tenantId)
    return existing ?? this.upsert(tenantId, input)
  }

  /** Create or update a tenant profile; the tenant must exist. */
  async upsert(tenantId: string, input: TenantProfileInput): Promise<TenantProfileView> {
    return this.options.db.withEntityManager(async (em) => {
      const tenant = await em.findOne(TenantRecord, { tenantId, applicationId: this.options.applicationId } as never)
      if (!tenant) throw new NotFoundError()
      let profile = await em.findOne(TenantProfileEntity, { tenantId } as never)
      if (!profile) {
        profile = em.create(TenantProfileEntity, { tenantId } as never)
        em.persist(profile)
      }
      profile.displayName = input.displayName ?? profile.displayName
      profile.avatar = input.avatar ?? profile.avatar
      profile.description = input.description ?? profile.description
      profile.contactName = input.contactName ?? profile.contactName
      profile.contactEmail = input.contactEmail ?? profile.contactEmail
      profile.locale = input.locale ?? profile.locale
      profile.timezone = input.timezone ?? profile.timezone
      profile.legalName = input.legalName ?? profile.legalName
      profile.registrationNo = input.registrationNo ?? profile.registrationNo
      profile.industry = input.industry ?? profile.industry
      profile.address = input.address ?? profile.address
      profile.metadataJson = input.metadata ?? profile.metadataJson
      await em.flush()
      return this.toView(profile, tenant.type)
    })
  }

  private toView(profile: TenantProfileEntity, tenantType: string): TenantProfileView {
    return {
      id: profile.tenantProfileId,
      tenantId: profile.tenantId,
      tenantType,
      displayName: profile.displayName,
      avatar: profile.avatar,
      description: profile.description,
      contactName: profile.contactName,
      contactEmail: profile.contactEmail,
      locale: profile.locale,
      timezone: profile.timezone,
      legalName: profile.legalName,
      registrationNo: profile.registrationNo,
      industry: profile.industry,
      address: profile.address,
      metadata: profile.metadataJson
    }
  }
}
