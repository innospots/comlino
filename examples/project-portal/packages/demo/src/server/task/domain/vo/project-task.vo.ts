/** Transport view returned by the project task module API. */
export interface ProjectTaskVo {
  id: string
  title: string
  detail: string
  status: 'OPEN' | 'DONE'
  createdAt: string
}
