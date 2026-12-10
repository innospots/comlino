/** Ownership types understood by the framework. */
export type OwnerType = 'user' | 'membership' | 'service' | 'system' | 'tenant' | 'workspace' | 'project'

/** 资源所有者的类型及其标识。 */
export interface Ownership {
  ownerType: OwnerType
  ownerId: string
}

/** Default ownership policy for SELF data scope. */
export type SelfOwnershipPolicy = 'owner' | 'creator' | 'ownerOrCreator'

/** 比较所有者 ID 与主体 ID；调用方负责检查所有者类型。 */
export function isOwner(ownership: Ownership, principalId: string): boolean {
  return ownership.ownerId === principalId
}

/** Build a stable scope key for owned resources. */
export function ownershipKey(ownership: Ownership): string {
  return `${ownership.ownerType}:${ownership.ownerId}`
}
