import type { ContactEntity } from '../entity/contact.entity.js'
import type { ContactModel } from '../model/contact.model.js'

export function contactToModel(entity: ContactEntity): ContactModel {
  return {
    email: entity.email ?? '',
    phone: entity.phone ?? '',
    website: entity.website ?? ''
  }
}
