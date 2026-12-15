import type { AuthorizationContext } from '@comlino/base'
import { TenantRepository, type DatabaseService } from '@comlino/core/database'
import { PRODUCT_LIST, PRODUCT_MANAGE } from '../domain/constants/product.constants.js'
import { TenantProductEntity } from '../domain/entity/tenant-product.entity.js'

/** Tenant product persistence: list and write use distinct resource grants. */
export class ProductRepository {
  private readonly read: TenantRepository<TenantProductEntity>
  private readonly write: TenantRepository<TenantProductEntity>

  constructor(db: DatabaseService) {
    this.read = new TenantRepository(db, {
      entity: TenantProductEntity,
      resource: PRODUCT_LIST,
      idField: 'productId'
    })
    this.write = new TenantRepository(db, {
      entity: TenantProductEntity,
      resource: PRODUCT_MANAGE,
      idField: 'productId',
      creatableFields: ['name', 'description', 'status']
    })
  }

  list(context: AuthorizationContext): Promise<TenantProductEntity[]> {
    return this.read.find(context, {}, { orderBy: { createdAt: 'desc' } }) as Promise<TenantProductEntity[]>
  }

  create(context: AuthorizationContext, input: { name: string; description?: string }): Promise<TenantProductEntity> {
    return this.write.create(context, {
      name: input.name,
      ...(input.description !== undefined ? { description: input.description } : {}),
      status: 'ACTIVE'
    }) as Promise<TenantProductEntity>
  }
}
