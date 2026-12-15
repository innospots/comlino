import type { ApiRegistry } from '@comlino/service'
import { PRODUCT_API_PATH, PRODUCT_MANAGE } from '../domain/constants/product.constants.js'
import type { ProductService } from '../service/product.service.js'
import { requireAuthorization, toProductVo } from './authorization.js'

const CREATE_PRODUCT_SCHEMA = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 128 },
    description: { type: 'string', maxLength: 512 }
  },
  additionalProperties: false
} as const

export function registerCreateProductEndpoint(api: ApiRegistry, service: ProductService): void {
  api.register({
    id: 'example.multi-tenant.demo.products.create',
    method: 'POST',
    summary: 'Create a product in the current tenant',
    tags: ['multi-tenant/products'],
    successStatus: 201,
    path: PRODUCT_API_PATH,
    access: { type: 'resource', resource: PRODUCT_MANAGE, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    schema: { body: CREATE_PRODUCT_SCHEMA },
    audit: { action: 'example.multi-tenant.demo.product.create', resource: PRODUCT_MANAGE },
    handler: async (request) =>
      toProductVo(
        await service.create(
          requireAuthorization(request),
          request.body as { name: string; description?: string }
        )
      )
  })
}
