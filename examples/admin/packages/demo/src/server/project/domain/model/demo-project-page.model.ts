import type { DemoProjectModel } from './demo-project.model.js'
import type { DemoProjectSummaryModel } from './demo-project-summary.model.js'

/** One filtered page of demo projects plus overall counts. */
export interface DemoProjectPageModel {
  items: DemoProjectModel[]
  total: number
  page: number
  pageSize: number
  summary: DemoProjectSummaryModel
}
