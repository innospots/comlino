import type { DemoProjectVo } from './demo-project.vo.js'
import type { DemoProjectMilestoneVo } from './demo-project-milestone.vo.js'

/** Project detail response: list fields plus description and milestones. */
export interface DemoProjectDetailVo extends DemoProjectVo {
  description: string
  milestones: DemoProjectMilestoneVo[]
}
