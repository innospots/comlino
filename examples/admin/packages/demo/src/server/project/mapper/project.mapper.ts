import type { DemoProjectMilestoneModel } from '../domain/model/demo-project-milestone.model.js'
import type { DemoProjectModel } from '../domain/model/demo-project.model.js'
import type { DemoProjectPageModel } from '../domain/model/demo-project-page.model.js'
import type { DemoProjectSummaryModel } from '../domain/model/demo-project-summary.model.js'
import type { DemoProjectDetailVo } from '../domain/vo/demo-project-detail.vo.js'
import type { DemoProjectMilestoneVo } from '../domain/vo/demo-project-milestone.vo.js'
import type { DemoProjectPageVo } from '../domain/vo/demo-project-page.vo.js'
import type { DemoProjectSummaryVo } from '../domain/vo/demo-project-summary.vo.js'
import type { DemoProjectVo } from '../domain/vo/demo-project.vo.js'

/** Project model -> transport-safe list VO. */
export function toDemoProjectVo(model: DemoProjectModel): DemoProjectVo {
  return {
    projectId: model.projectId,
    name: model.name,
    owner: model.owner,
    status: model.status,
    priority: model.priority,
    progress: model.progress,
    members: model.members,
    tags: [...model.tags],
    updatedAt: model.updatedAt
  }
}

/** Project model -> detail VO with description and milestones. */
export function toDemoProjectDetailVo(model: DemoProjectModel): DemoProjectDetailVo {
  return {
    ...toDemoProjectVo(model),
    description: model.description,
    milestones: model.milestones.map(toMilestoneVo)
  }
}

/** Summary model -> summary VO. */
export function toDemoProjectSummaryVo(model: DemoProjectSummaryModel): DemoProjectSummaryVo {
  return {
    total: model.total,
    active: model.byStatus.active,
    paused: model.byStatus.paused,
    done: model.byStatus.done
  }
}

/** Page model -> page VO. */
export function toDemoProjectPageVo(model: DemoProjectPageModel): DemoProjectPageVo {
  return {
    items: model.items.map(toDemoProjectVo),
    total: model.total,
    page: model.page,
    pageSize: model.pageSize,
    summary: toDemoProjectSummaryVo(model.summary)
  }
}

function toMilestoneVo(milestone: DemoProjectMilestoneModel): DemoProjectMilestoneVo {
  return {
    title: milestone.title,
    status: milestone.status,
    dueAt: milestone.dueAt
  }
}
