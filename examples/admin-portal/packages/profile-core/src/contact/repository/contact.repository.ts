import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import { TenantRepository, type DatabaseService } from '@comlino/core/database'
import { CONTACT_READ, CONTACT_UPDATE } from '../domain/constants/contact.constants.js'
import { ContactEntity } from '../domain/entity/contact.entity.js'
import type { ContactModel } from '../domain/model/contact.model.js'
import type { ContactStore } from '../domain/store/contact.store.js'

/** Portal-side contact persistence with separate read/update authorization. */
export class ContactRepository implements ContactStore {
  private readonly read: TenantRepository<ContactEntity>
  private readonly write: TenantRepository<ContactEntity>

  constructor(db: DatabaseService) {
    this.read = new TenantRepository(db, {
      entity: ContactEntity,
      resource: CONTACT_READ,
      idField: 'contactId'
    })
    this.write = new TenantRepository(db, {
      entity: ContactEntity,
      resource: CONTACT_UPDATE,
      idField: 'contactId',
      creatableFields: ['principalId', 'email', 'phone', 'website'],
      updatableFields: ['email', 'phone', 'website']
    })
  }

  async find(context: AuthorizationContext, principalId: string): Promise<ContactEntity | null> {
    return (await this.read.findOne(context, { principalId } as FilterQuery<ContactEntity>)) as ContactEntity | null
  }

  async findForUpdate(
    context: AuthorizationContext,
    principalId: string
  ): Promise<ContactEntity | null> {
    return (await this.write.findOne(context, { principalId } as FilterQuery<ContactEntity>)) as ContactEntity | null
  }

  async save(
    context: AuthorizationContext,
    principalId: string,
    model: ContactModel
  ): Promise<ContactEntity> {
    // Look up through the write repository so CONTACT_UPDATE is the authorized
    // resource, not the read resource.
    const existing = await this.findForUpdate(context, principalId)
    if (existing !== null) {
      return (await this.write.update(context, existing.contactId, { ...model })) as ContactEntity
    }
    return (await this.write.create(context, { principalId, ...model })) as ContactEntity
  }
}
