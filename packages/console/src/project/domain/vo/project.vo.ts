/**
 * Project transport view.
 *
 * The tenant/workspace ids are omitted: the caller already selected that scope,
 * so echoing them back widens the response without adding information.
 */
export interface ProjectVo {
  id: string
  code: string
  name: string
  status: string
}
