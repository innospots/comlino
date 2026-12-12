import type { DemoProjectVo } from './demo-project.vo.js'
import type { DemoProjectSummaryVo } from './demo-project-summary.vo.js'

/** Paginated demo project response. */
export interface DemoProjectPageVo {
  items: DemoProjectVo[]
  total: number
  page: number
  pageSize: number
  summary: DemoProjectSummaryVo
}
