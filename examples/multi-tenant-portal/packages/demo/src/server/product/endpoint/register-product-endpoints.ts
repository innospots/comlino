import type { ApiRegistry } from '@comlino/service'
import type { ProductService } from '../service/product.service.js'
import { registerCreateProductEndpoint } from './create-product.endpoint.js'
import { registerListProductsEndpoint } from './list-products.endpoint.js'

export function registerProductEndpoints(api: ApiRegistry, service: ProductService): void {
  registerCreateProductEndpoint(api, service)
  registerListProductsEndpoint(api, service)
}
