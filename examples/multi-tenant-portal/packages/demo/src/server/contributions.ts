import type { ContributionRegistrar } from '@comlino/core/runtime'
import { PRODUCT_LIST, PRODUCT_MANAGE } from './product/domain/constants/product.constants.js'
import { TenantProductEntity } from './product/domain/entity/tenant-product.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([TenantProductEntity])
  registrar.migrations('./migrations')
  registrar.messages('example.multi-tenant.demo', './resources/i18n')
  registrar.resources([
    {
      code: PRODUCT_LIST,
      labelKey: 'example.multi-tenant.demo.product.list',
      scope: 'tenant',
      targets: ['portal']
    },
    {
      code: PRODUCT_MANAGE,
      labelKey: 'example.multi-tenant.demo.product.manage',
      scope: 'tenant',
      targets: ['portal']
    }
  ])
}
