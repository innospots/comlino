import type { DemoMilestoneStatus } from '../types/demo-project.types.js'

/** One milestone of a demo project. */
export interface DemoProjectMilestoneModel {
  title: string
  status: DemoMilestoneStatus
  dueAt: string
}
