import type { AdminPreferenceVo } from './admin-preference.vo.js'

/** Paginated admin preference response. */
export interface AdminPreferencePageVo {
  items: AdminPreferenceVo[]
  total: number
  page: number
  pageSize: number
}
