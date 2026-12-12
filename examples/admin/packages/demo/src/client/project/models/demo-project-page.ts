import type { DemoProjectRow } from './demo-project-row.js'
import type { DemoProjectSummary } from './demo-project-summary.js'

/** Paginated project response consumed by the board. */
export interface DemoProjectPage {
  items: DemoProjectRow[]
  total: number
  page: number
  pageSize: number
  summary: DemoProjectSummary
}
