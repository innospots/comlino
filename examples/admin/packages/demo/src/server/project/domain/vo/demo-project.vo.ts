import type { DemoProjectPriority, DemoProjectStatus } from '../types/demo-project.types.js'

/** Safe project fields rendered by the client list and board. */
export interface DemoProjectVo {
  projectId: string
  name: string
  owner: string
  status: DemoProjectStatus
  priority: DemoProjectPriority
  progress: number
  members: number
  tags: string[]
  updatedAt: string
}
