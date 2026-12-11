import { AuthorizationError, NotFoundError, type AuthorizationContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { FilterQuery } from '@mikro-orm/core'
import { PreferenceEntity } from '../domain/entity/preference.entity.js'

export interface AdminPreferenceFilter {
  tenantId?: string
  page: number
  pageSize: number
}

/**
 * Cross-tenant preference reader used by the admin module.
 *
 * It deliberately does NOT reuse `TenantRepository`: that repository requires a
 * tenant scope. Admin reads across tenants only behind a system-scope operations
 * resource and with an explicit filter.
 */
export class PreferenceAdminRepository {
  constructor(private readonly db: DatabaseService) {}

  private assertSystem(context: AuthorizationContext): void {
    if (context.scope.type !== 'system') {
      throw new AuthorizationError(undefined, { reason: 'admin preference access requires system scope' })
    }
  }

  async list(
    context: AuthorizationContext,
    filter: AdminPreferenceFilter
  ): Promise<{ items: PreferenceEntity[]; total: number }> {
    this.assertSystem(context)
    const where = filter.tenantId === undefined ? {} : { tenantId: filter.tenantId }
    const [items, total] = await this.db.withEntityManager((em) =>
      em.findAndCount(PreferenceEntity, where as FilterQuery<PreferenceEntity>, {
        limit: filter.pageSize,
        offset: (filter.page - 1) * filter.pageSize,
        orderBy: { updatedAt: 'desc' }
      })
    )
    return { items: items as PreferenceEntity[], total }
  }

  async find(
    context: AuthorizationContext,
    tenantId: string,
    principalId: string
  ): Promise<PreferenceEntity> {
    this.assertSystem(context)
    const entity = await this.db.withEntityManager((em) =>
      em.findOne(PreferenceEntity, { tenantId, principalId } as FilterQuery<PreferenceEntity>)
    )
    if (entity === null) throw new NotFoundError()
    return entity as PreferenceEntity
  }
}
