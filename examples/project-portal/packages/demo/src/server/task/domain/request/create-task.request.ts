/** Input accepted by the project task domain service. */
export interface CreateTaskRequest {
  title: string
  detail: string
  status?: 'OPEN' | 'DONE'
}
