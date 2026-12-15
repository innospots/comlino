import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { DatabaseService } from '@comlino/core/database'
import { ProductRepository } from './product/repository/product.repository.js'
import { ProductService } from './product/service/product.service.js'
import { registerProductEndpoints } from './product/endpoint/register-product-endpoints.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const service = new ProductService(new ProductRepository(db))
  registerProductEndpoints(context.get('api') as ApiRegistry, service)
}

component.inject = ['api', 'database']
