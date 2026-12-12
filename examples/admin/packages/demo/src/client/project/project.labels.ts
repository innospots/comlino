import type { DemoMilestoneStatus } from './models/demo-project-milestone.js'
import type { DemoProjectPriority, DemoProjectStatus } from './models/demo-project-row.js'

/** Human labels for project status values (page locale is zh-CN). */
export const PROJECT_STATUS_LABELS: Record<DemoProjectStatus, string> = {
  active: '进行中',
  paused: '已暂停',
  done: '已完成'
}

/** Human labels for project priority values. */
export const PROJECT_PRIORITY_LABELS: Record<DemoProjectPriority, string> = {
  high: '高',
  medium: '中',
  low: '低'
}

/** Human labels for milestone states. */
export const MILESTONE_STATUS_LABELS: Record<DemoMilestoneStatus, string> = {
  done: '已完成',
  active: '进行中',
  pending: '未开始'
}
