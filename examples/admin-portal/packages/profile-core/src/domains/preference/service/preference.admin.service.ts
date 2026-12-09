import type { AuthorizationContext } from '@comlino/base'
import type { PreferenceEntity } from '../entity/preference.entity.js'
import {
  PreferenceAdminRepository,
  type AdminPreferenceFilter
} from '../repository/preference.admin.repository.js'

/** Cross-tenant read model consumed only by the admin adapter. */
export class ProfileAdminService {
  constructor(private readonly repository: PreferenceAdminRepository) {}

  list(
    context: AuthorizationContext,
    filter: AdminPreferenceFilter
  ): Promise<{ items: PreferenceEntity[]; total: number }> {
    return this.repository.list(context, filter)
  }

  get(context: AuthorizationContext, tenantId: string, principalId: string): Promise<PreferenceEntity> {
    return this.repository.find(context, tenantId, principalId)
  }
}
