/** Transport-safe workspace summary returned by `GET /api/workspaces`. */
export interface WorkspaceSummary {
  id: string
  code: string
  name: string
  status: string
}

/** Workspace member returned by `GET /api/workspaces/:workspaceId/members`. */
export interface WorkspaceMemberRow {
  userId: string
  joinedAt: string
}

/** Tenant user returned by `GET /api/iam/users`. */
export interface WorkspaceUserRow {
  id: string
  username: string
  displayName: string
  email?: string
  status: string
}

/** Workspace member role assignment. */
export interface MemberRoleRow {
  userId: string
  role: string
}
