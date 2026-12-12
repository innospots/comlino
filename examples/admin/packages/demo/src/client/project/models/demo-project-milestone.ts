/** State of one milestone on the detail page. */
export type DemoMilestoneStatus = 'done' | 'active' | 'pending'

/** One milestone exposed by the project detail endpoint. */
export interface DemoProjectMilestone {
  title: string
  status: DemoMilestoneStatus
  dueAt: string
}
