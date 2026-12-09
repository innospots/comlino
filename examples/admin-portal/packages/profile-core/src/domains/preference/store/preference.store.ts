import type { AuthorizationContext } from '@comlino/base'
import type { PreferenceEntity } from '../entity/preference.entity.js'
import type { PreferenceModel } from '../model/preference.model.js'

/**
 * Persistence port used by the domain service.
 *
 * Portal supplies a tenant-scoped implementation. Admin never reuses that
 * implementation for cross-tenant reads; it uses a system-scoped reader in
 * `server/admin/repositories`.
 */
export interface PreferenceStore {
  find(context: AuthorizationContext, principalId: string): Promise<PreferenceEntity | null>
  /**
   * Read under the update resource. A partial update starts from the current
   * row, and the read resource would reject a request authorized for update.
   */
  findForUpdate(context: AuthorizationContext, principalId: string): Promise<PreferenceEntity | null>
  save(context: AuthorizationContext, principalId: string, model: PreferenceModel): Promise<PreferenceEntity>
}
