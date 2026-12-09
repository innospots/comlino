/** Organization node transport view; the tenant id is implied by the request. */
export interface OrganizationVo {
  id: string
  parentId?: string
  code: string
  name: string
  status: string
}
