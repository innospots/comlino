/** Admin-facing view: includes tenant and principal identity. */
export interface AdminPreferenceVo {
  tenantId: string
  principalId: string
  displayName: string
  locale: string
  timezone: string
  updatedAt: string
}

export interface AdminPreferencePageVo {
  items: AdminPreferenceVo[]
  total: number
  page: number
  pageSize: number
}
