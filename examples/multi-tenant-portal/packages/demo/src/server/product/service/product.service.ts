import { CommonCodes, ValidationError, type AuthorizationContext } from '@comlino/base'
import type { TenantProductEntity } from '../domain/entity/tenant-product.entity.js'
import type { ProductRepository } from '../repository/product.repository.js'

/** Tenant product domain rules. */
export class ProductService {
  constructor(private readonly repository: ProductRepository) {}

  list(context: AuthorizationContext): Promise<TenantProductEntity[]> {
    return this.repository.list(context)
  }

  async create(
    context: AuthorizationContext,
    input: { name: string; description?: string }
  ): Promise<TenantProductEntity> {
    const name = input.name?.trim()
    if (!name) {
      throw new ValidationError(
        [{ field: 'name', code: 'REQUIRED', message: 'product name is required' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    if (name.length > 128) {
      throw new ValidationError(
        [{ field: 'name', code: 'TOO_LONG', message: 'product name is too long' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    const description = input.description?.trim()
    if (description !== undefined && description.length > 512) {
      throw new ValidationError(
        [{ field: 'description', code: 'TOO_LONG', message: 'description is too long' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    return this.repository.create(context, {
      name,
      ...(description !== undefined && description !== '' ? { description } : {})
    })
  }
}
