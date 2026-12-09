/**
 * File transport view.
 *
 * The object key and owner id stay server-side: the key is an internal storage
 * address and the owner is implicit in the request scope.
 */
export interface FileVo {
  id: string
  name: string
  mime: string
  size: number
  digest: string
  status: string
  createdAt: Date
}
