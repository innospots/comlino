import type { AuthorizationContext } from '@comlino/base'
import { preferenceToAdminModel } from '../domain/mapper/preference.admin.mapper.js'
import type { PreferenceAdminModel } from '../domain/model/preference.admin.model.js'
import {
  PreferenceAdminRepository,
  type AdminPreferenceFilter
} from '../repository/preference.admin.repository.js'

/** Cross-tenant read model consumed only by the admin adapter. */
export class ProfileAdminService {
  constructor(private readonly repository: PreferenceAdminRepository) {}

  async list(
    context: AuthorizationContext,
    filter: AdminPreferenceFilter
  ): Promise<{ items: PreferenceAdminModel[]; total: number }> {
    const result = await this.repository.list(context, filter)
    return {
      items: result.items.map(preferenceToAdminModel),
      total: result.total
    }
  }

  async get(
    context: AuthorizationContext,
    tenantId: string,
    principalId: string
  ): Promise<PreferenceAdminModel> {
    return preferenceToAdminModel(await this.repository.find(context, tenantId, principalId))
  }
}
