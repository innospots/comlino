/**
 * Tenant profile service.
 *
 * A profile is optional 1:1 metadata attached to any Tenant type. It is not a
 * scope and never participates in authorization. Organization/enterprise legal
 * fields are nullable; personal/team profiles can use the common fields.
 */
import { NotFoundError } from '@comlino/base'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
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
  private readonly tenants: BoundaryRepository<TenantRecord>
  private readonly profiles: BoundaryRepository<TenantProfileEntity>

  constructor(private readonly options: { applicationId: string; db: DatabaseService }) {
    this.tenants = options.db.boundaryRepository(TenantRecord, { applicationId: options.applicationId })
    this.profiles = options.db.boundaryRepository(TenantProfileEntity, {})
  }

  /** Read a profile; a missing profile is not an error. */
  async get(tenantId: string): Promise<TenantProfileView | undefined> {
    const tenant = await this.tenants.findOne({ tenantId })
    if (!tenant) throw new NotFoundError()
    const profile = await this.profiles.findOne({ tenantId })
    return profile ? this.toView(profile, tenant.type) : undefined
  }

  /** Create the profile only when missing; existing values are never overwritten. */
  async ensure(tenantId: string, input: TenantProfileInput = {}): Promise<TenantProfileView> {
    const existing = await this.get(tenantId)
    return existing ?? this.upsert(tenantId, input)
  }

  /** Create or update a tenant profile; the tenant must exist. */
  async upsert(tenantId: string, input: TenantProfileInput): Promise<TenantProfileView> {
    const tenant = await this.tenants.findOne({ tenantId })
    if (!tenant) throw new NotFoundError()
    let profile = await this.profiles.findOne({ tenantId })
    if (!profile) {
      const data = Object.fromEntries(
        Object.entries(input).filter(([, value]) => value !== undefined)
      ) as Record<string, unknown>
      if (input.metadata !== undefined) data.metadataJson = input.metadata
      delete data.metadata
      profile = await this.profiles.create({ tenantId, ...data })
    } else {
      const patch = Object.fromEntries(
        Object.entries(input).filter(([, value]) => value !== undefined)
      ) as Record<string, unknown>
      if (input.metadata !== undefined) patch.metadataJson = input.metadata
      delete patch.metadata
      if (Object.keys(patch).length > 0) {
        await this.profiles.nativeUpdate({ tenantProfileId: profile.tenantProfileId }, patch)
        profile = await this.profiles.findOne({ tenantId })
      }
    }
    if (!profile) throw new NotFoundError()
    return this.toView(profile, tenant.type)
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
