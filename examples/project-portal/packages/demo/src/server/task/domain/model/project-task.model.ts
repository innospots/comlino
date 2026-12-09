/** Realm-neutral project task returned by the domain service. */
export interface ProjectTaskModel {
  id: string
  title: string
  detail: string
  status: 'OPEN' | 'DONE'
  createdAt: string
}
