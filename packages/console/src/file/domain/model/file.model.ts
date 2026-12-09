/** Realm-neutral file metadata model. */
export interface FileModel {
  id: string
  name: string
  mime: string
  size: number
  digest: string
  status: string
  createdAt: Date
}
