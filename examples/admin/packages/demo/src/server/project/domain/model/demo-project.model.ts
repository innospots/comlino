import type { DemoProjectPriority, DemoProjectStatus } from '../types/demo-project.types.js'
import type { DemoProjectMilestoneModel } from './demo-project-milestone.model.js'

/**
 * Demo project read model.
 *
 * The data is deterministic in-memory mock data; the shape mirrors what a real
 * repository-backed model would expose to the service layer.
 */
export interface DemoProjectModel {
  projectId: string
  name: string
  owner: string
  status: DemoProjectStatus
  priority: DemoProjectPriority
  progress: number
  members: number
  tags: string[]
  updatedAt: string
  description: string
  milestones: DemoProjectMilestoneModel[]
}
