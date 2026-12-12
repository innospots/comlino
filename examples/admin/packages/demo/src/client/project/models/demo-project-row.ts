/** Lifecycle state of a demo project, mirrored from the list endpoint VO. */
export type DemoProjectStatus = 'active' | 'paused' | 'done'

/** Delivery priority of a demo project, mirrored from the list endpoint VO. */
export type DemoProjectPriority = 'high' | 'medium' | 'low'

/** One project row rendered by the board. */
export interface DemoProjectRow {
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
