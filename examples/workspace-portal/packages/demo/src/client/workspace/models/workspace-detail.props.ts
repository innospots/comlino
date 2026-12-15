import type { WorkspaceMemberRow, WorkspaceSummary } from './workspace.js'

export interface WorkspaceDetailProps {
  workspaceId?: string
  workspaces?: WorkspaceSummary[]
  members?: WorkspaceMemberRow[]
  permissions?: string[]
  loading?: boolean
  membersLoading?: boolean
}
