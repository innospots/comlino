import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Authorization context for product endpoints; route access already guarantees it. */
export function requireAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

/** Transport mapping for a tenant product. */
export function toProductVo(entity: {
  productId: string
  name: string
  description?: string
  status: string
  createdAt: Date
}): {
  id: string
  name: string
  description?: string
  status: string
  createdAt: Date
} {
  return {
    id: entity.productId,
    name: entity.name,
    ...(entity.description !== undefined ? { description: entity.description } : {}),
    status: entity.status,
    createdAt: entity.createdAt
  }
}
