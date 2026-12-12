import type { DemoProjectMilestone } from './demo-project-milestone.js'
import type { DemoProjectRow } from './demo-project-row.js'

/** Project detail response: list fields plus description and milestones. */
export interface DemoProjectDetail extends DemoProjectRow {
  description: string
  milestones: DemoProjectMilestone[]
}
