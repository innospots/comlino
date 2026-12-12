/** Query accepted by the demo project list endpoint. */
export interface DemoProjectListQuery {
  status?: string
  keyword?: string
  page?: number
  pageSize?: number
}
