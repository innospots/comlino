import type { AdminPreferenceRow } from './admin-preference-row'

/** Paginated admin preference list rendered by the table. */
export interface AdminPreferencePage {
  items: AdminPreferenceRow[]
  total: number
}
