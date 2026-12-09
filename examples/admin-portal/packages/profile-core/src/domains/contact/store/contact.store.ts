import type { AuthorizationContext } from '@comlino/base'
import type { ContactEntity } from '../entity/contact.entity.js'
import type { ContactModel } from '../model/contact.model.js'

export interface ContactStore {
  find(context: AuthorizationContext, principalId: string): Promise<ContactEntity | null>
  /** Read under the update resource for a partial update. */
  findForUpdate(context: AuthorizationContext, principalId: string): Promise<ContactEntity | null>
  save(context: AuthorizationContext, principalId: string, model: ContactModel): Promise<ContactEntity>
}
