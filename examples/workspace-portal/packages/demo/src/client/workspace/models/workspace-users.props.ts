import type { MemberRoleRow, WorkspaceMemberRow, WorkspaceUserRow } from './workspace.js'

export interface WorkspaceUsersProps {
  workspaceId?: string
  members?: WorkspaceMemberRow[]
  users?: WorkspaceUserRow[]
  memberRoles?: MemberRoleRow[]
  permissions?: string[]
  loading?: boolean
}
