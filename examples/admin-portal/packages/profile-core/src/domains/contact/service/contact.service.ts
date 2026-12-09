import type { AuthorizationContext } from '@comlino/base'
import { contactToModel } from '../mapper/contact.mapper.js'
import type { ContactModel } from '../model/contact.model.js'
import type { ContactRequest } from '../request/contact.request.js'
import type { ContactStore } from '../store/contact.store.js'

/** Realm-neutral contact rules: normalization and persistence. */
export class ContactService {
  constructor(private readonly store: ContactStore) {}

  async get(context: AuthorizationContext, principalId: string): Promise<ContactModel> {
    const entity = await this.store.find(context, principalId)
    return entity === null ? { email: '', phone: '', website: '' } : contactToModel(entity)
  }

  async update(
    context: AuthorizationContext,
    principalId: string,
    input: ContactRequest
  ): Promise<ContactModel> {
    const existing = await this.store.findForUpdate(context, principalId)
    const current = existing === null ? { email: '', phone: '', website: '' } : contactToModel(existing)
    const next = normalizeContact(input, current)
    const entity = await this.store.save(context, principalId, next)
    return contactToModel(entity)
  }
}

function pick(value: unknown, fallback: string, maxLength: number): string {
  if (value === undefined) return fallback
  if (typeof value !== 'string') return fallback
  return value.trim().slice(0, maxLength)
}

export function normalizeContact(input: ContactRequest, fallback: ContactModel): ContactModel {
  return {
    email: pick(input.email, fallback.email, 256),
    phone: pick(input.phone, fallback.phone, 32),
    website: pick(input.website, fallback.website, 256)
  }
}
