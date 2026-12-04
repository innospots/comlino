/** Ownership types understood by the framework. */
export type OwnerType = 'user' | 'membership' | 'service' | 'system' | 'tenant' | 'workspace' | 'project'

export interface Ownership {
  ownerType: OwnerType
  ownerId: string
}

/** Default ownership policy for SELF data scope. */
export type SelfOwnershipPolicy = 'owner' | 'creator' | 'ownerOrCreator'

export function isOwner(ownership: Ownership, principalId: string): boolean {
  return ownership.ownerId === principalId
}

/** Build a stable scope key for owned resources. */
export function ownershipKey(ownership: Ownership): string {
  return `${ownership.ownerType}:${ownership.ownerId}`
}
