/** Cross-tenant preference read model consumed by the admin adapter. */
export interface PreferenceAdminModel {
  tenantId: string
  principalId: string
  displayName: string
  locale: string
  timezone: string
  updatedAt: Date
}
