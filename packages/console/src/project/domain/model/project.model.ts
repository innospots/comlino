/** Realm-neutral project model. */
export interface ProjectModel {
  id: string
  code: string
  name: string
  tenantId: string
  workspaceId: string
  status: string
}
