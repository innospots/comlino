/** Realm-neutral organization tree node model. */
export interface OrganizationModel {
  id: string
  tenantId: string
  parentId?: string
  code: string
  name: string
  status: string
}
