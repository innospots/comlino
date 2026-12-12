import type { DemoProjectStatus } from '../types/demo-project.types.js'

/** Counts per status over the whole mock data set. */
export interface DemoProjectSummaryModel {
  total: number
  byStatus: Record<DemoProjectStatus, number>
}
