import type { DemoMilestoneStatus } from '../types/demo-project.types.js'

/** One milestone exposed by the project detail endpoint. */
export interface DemoProjectMilestoneVo {
  title: string
  status: DemoMilestoneStatus
  dueAt: string
}
