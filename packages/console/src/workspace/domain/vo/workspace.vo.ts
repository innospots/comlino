/**
 * Workspace transport view.
 *
 * The tenant id is deliberately absent: the caller already selected the tenant,
 * so echoing it back adds no information and widens what a response can leak.
 */
export interface WorkspaceVo {
  id: string
  code: string
  name: string
  status: string
}
