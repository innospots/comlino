import type { WorkspaceMemberRow, WorkspaceSummary } from './workspace.js'

export interface WorkspaceDetailProps {
  workspaceId?: string
  workspaces?: WorkspaceSummary[]
  members?: WorkspaceMemberRow[]
  loading?: boolean
  membersLoading?: boolean
}
