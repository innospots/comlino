import type { WorkspaceSummary } from './workspace.js'

export interface WorkspaceCardListProps {
  workspaces?: WorkspaceSummary[]
  loading?: boolean
}
