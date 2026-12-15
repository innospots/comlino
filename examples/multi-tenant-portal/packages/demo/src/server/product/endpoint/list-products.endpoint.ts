import type { ApiRegistry } from '@comlino/service'
import { PRODUCT_API_PATH, PRODUCT_LIST } from '../domain/constants/product.constants.js'
import type { ProductService } from '../service/product.service.js'
import { requireAuthorization, toProductVo } from './authorization.js'

export function registerListProductsEndpoint(api: ApiRegistry, service: ProductService): void {
  api.register({
    id: 'example.multi-tenant.demo.products.list',
    method: 'GET',
    summary: 'List the current tenant products',
    tags: ['multi-tenant/products'],
    path: PRODUCT_API_PATH,
    access: { type: 'resource', resource: PRODUCT_LIST, scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: async (request) => {
      const rows = await service.list(requireAuthorization(request))
      return rows.map(toProductVo)
    }
  })
}
