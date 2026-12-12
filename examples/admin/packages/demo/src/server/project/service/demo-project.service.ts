import { NotFoundError } from '@comlino/base'
import type { DemoProjectModel } from '../domain/model/demo-project.model.js'
import type { DemoProjectPageModel } from '../domain/model/demo-project-page.model.js'
import type { DemoProjectSummaryModel } from '../domain/model/demo-project-summary.model.js'
import type { DemoProjectStatus } from '../domain/types/demo-project.types.js'
import { DEMO_PROJECT_FIXTURES } from '../mock/demo-project.mock.js'

/** Filter and pagination accepted by {@link DemoProjectService.list}. */
export interface DemoProjectListFilter {
  status?: string
  keyword?: string
  page: number
  pageSize: number
}

/**
 * Read-only demo project service over in-memory fixtures.
 *
 * There is no repository or transaction here on purpose: the example shows the
 * extension contract (service -> VO -> endpoint) without a database. A real
 * business feature would own an entity, a scoped repository and a migration.
 */
export class DemoProjectService {
  private readonly projects: readonly DemoProjectModel[]

  constructor(projects: readonly DemoProjectModel[] = DEMO_PROJECT_FIXTURES) {
    this.projects = projects
  }

  /** Filtered, paginated project page plus counts over the whole data set. */
  list(filter: DemoProjectListFilter): DemoProjectPageModel {
    const status = normalizeStatus(filter.status)
    const keyword = filter.keyword?.trim().toLowerCase() ?? ''
    const matched = this.projects.filter((project) => {
      if (status !== undefined && project.status !== status) return false
      if (keyword === '') return true
      return (
        project.name.toLowerCase().includes(keyword) ||
        project.owner.toLowerCase().includes(keyword) ||
        project.tags.some((tag) => tag.toLowerCase().includes(keyword))
      )
    })
    const start = (filter.page - 1) * filter.pageSize
    return {
      items: matched.slice(start, start + filter.pageSize),
      total: matched.length,
      page: filter.page,
      pageSize: filter.pageSize,
      summary: this.summary()
    }
  }

  /** One project by id; a missing row is a 404, never an empty success. */
  get(projectId: string): DemoProjectModel {
    const project = this.projects.find((candidate) => candidate.projectId === projectId)
    if (project === undefined) throw new NotFoundError()
    return project
  }

  /** Counts per status over the whole mock data set. */
  summary(): DemoProjectSummaryModel {
    const byStatus: Record<DemoProjectStatus, number> = { active: 0, paused: 0, done: 0 }
    for (const project of this.projects) byStatus[project.status] += 1
    return { total: this.projects.length, byStatus }
  }
}

function normalizeStatus(value: string | undefined): DemoProjectStatus | undefined {
  if (value === 'active' || value === 'paused' || value === 'done') return value
  return undefined
}
