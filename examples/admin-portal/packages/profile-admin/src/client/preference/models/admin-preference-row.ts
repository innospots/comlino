/** One cross-tenant preference row rendered by the admin table. */
export interface AdminPreferenceRow {
  tenantId: string
  principalId: string
  displayName: string
  locale: string
  timezone: string
  updatedAt: string
}
