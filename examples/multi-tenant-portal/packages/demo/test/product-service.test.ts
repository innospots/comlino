import { describe, expect, it } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import { ProductService } from '../src/server/product/service/product.service.js'
import type { ProductRepository } from '../src/server/product/repository/product.repository.js'
import type { TenantProductEntity } from '../src/server/product/domain/entity/tenant-product.entity.js'

function serviceWith(repository: Pick<ProductRepository, 'list' | 'create'>): ProductService {
  return new ProductService(repository as ProductRepository)
}

const actor = { principal: { id: 'u1', kind: 'user' } } as AuthorizationContext

describe('multi-tenant product service', () => {
  it('validates and trims product names', async () => {
    const created: Array<{ name: string; description?: string }> = []
    const service = serviceWith({
      async list() {
        return []
      },
      async create(_context, input) {
        created.push(input)
        return { productId: 'prd_1', name: input.name, status: 'ACTIVE' } as TenantProductEntity
      }
    })
    const row = await service.create(actor, { name: '  Risk API  ', description: '  desc  ' })
    expect(row.name).toBe('Risk API')
    expect(created).toEqual([{ name: 'Risk API', description: 'desc' }])
    await expect(service.create(actor, { name: '   ' })).rejects.toThrow(/product name is required/)
  })
})
