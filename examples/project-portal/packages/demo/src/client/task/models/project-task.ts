/** Project task row consumed by the custom client component. */
export interface ProjectTask {
  id: string
  title: string
  detail: string
  status: 'OPEN' | 'DONE'
  createdAt: string
}
