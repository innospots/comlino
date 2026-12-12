import type { DemoProjectStatus } from '../types/demo-project.types.js'

/** Status counts returned with every project page. */
export interface DemoProjectSummaryVo {
  total: number
  active: number
  paused: number
  done: number
}
