import type { WorkspaceMemberRow, WorkspaceUserRow } from './workspace.js'

export interface WorkspaceUsersProps {
  workspaceId?: string
  members?: WorkspaceMemberRow[]
  users?: WorkspaceUserRow[]
  loading?: boolean
}
