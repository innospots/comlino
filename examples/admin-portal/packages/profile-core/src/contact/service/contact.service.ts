import { BusinessError, type AuthorizationContext } from '@comlino/base'
import { contactToModel } from '../domain/mapper/contact.mapper.js'
import type { ContactModel } from '../domain/model/contact.model.js'
import type { ContactRequest } from '../domain/request/contact.request.js'
import type { ContactStore } from '../domain/store/contact.store.js'
import { ContactCodes } from '../domain/status/contact.status.js'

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
    assertContact(next)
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

function assertContact(model: ContactModel): void {
  if (model.email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(model.email)) {
    throw new BusinessError(ContactCodes.INVALID_EMAIL, { field: 'email' })
  }
  if (model.website !== '') {
    try {
      const url = new URL(model.website)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('unsupported protocol')
      }
    } catch {
      throw new BusinessError(ContactCodes.INVALID_WEBSITE, { field: 'website' })
    }
  }
}
