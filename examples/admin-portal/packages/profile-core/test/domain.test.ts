import { describe, expect, it } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import {
  ContactService,
  normalize,
  normalizeContact,
  PreferenceService,
  type ContactEntity,
  type ContactModel,
  type ContactStore,
  type PreferenceEntity,
  type PreferenceModel,
  type PreferenceStore
} from '../src/index.js'

function context(overrides: Partial<AuthorizationContext> = {}): AuthorizationContext {
  return {
    principal: { id: 'user-1', kind: 'user', displayName: 'Alice' },
    locale: 'zh-CN',
    timezone: 'Asia/Shanghai',
    ...overrides
  } as unknown as AuthorizationContext
}

class MemoryPreferenceStore implements PreferenceStore {
  readonly rows = new Map<string, PreferenceEntity>()

  async find(_context: AuthorizationContext, principalId: string): Promise<PreferenceEntity | null> {
    return this.rows.get(principalId) ?? null
  }

  async findForUpdate(_context: AuthorizationContext, principalId: string): Promise<PreferenceEntity | null> {
    return this.rows.get(principalId) ?? null
  }

  async save(
    _context: AuthorizationContext,
    principalId: string,
    model: PreferenceModel
  ): Promise<PreferenceEntity> {
    const entity = {
      preferenceId: 'prf-1',
      tenantId: 'tenant-1',
      principalId,
      ...model,
      createdAt: new Date(),
      updatedAt: new Date()
    } as PreferenceEntity
    this.rows.set(principalId, entity)
    return entity
  }
}

class MemoryContactStore implements ContactStore {
  readonly rows = new Map<string, ContactEntity>()

  async find(_context: AuthorizationContext, principalId: string): Promise<ContactEntity | null> {
    return this.rows.get(principalId) ?? null
  }

  async findForUpdate(_context: AuthorizationContext, principalId: string): Promise<ContactEntity | null> {
    return this.rows.get(principalId) ?? null
  }

  async save(
    _context: AuthorizationContext,
    principalId: string,
    model: ContactModel
  ): Promise<ContactEntity> {
    const entity = {
      contactId: 'pct-1',
      tenantId: 'tenant-1',
      principalId,
      email: model.email,
      phone: model.phone,
      website: model.website,
      createdAt: new Date(),
      updatedAt: new Date()
    } as ContactEntity
    this.rows.set(principalId, entity)
    return entity
  }
}

describe('preference domain', () => {
  it('returns identity/session defaults before the user saves anything', async () => {
    const service = new PreferenceService(new MemoryPreferenceStore())
    await expect(service.get(context(), 'user-1')).resolves.toEqual({
      displayName: 'Alice',
      locale: 'zh-CN',
      timezone: 'Asia/Shanghai'
    })
  })

  it('merges a partial update, trims values and persists per principal', async () => {
    const store = new MemoryPreferenceStore()
    const service = new PreferenceService(store)
    const updated = await service.update(context(), 'user-1', { displayName: '  Alice Chen  ' })
    expect(updated.displayName).toBe('Alice Chen')
    expect(updated.locale).toBe('zh-CN')
    expect(store.rows.get('user-1')?.displayName).toBe('Alice Chen')
    expect(store.rows.get('user-2')).toBeUndefined()
  })

  it('falls back when an input is blank or the wrong type', () => {
    expect(
      normalize(
        { displayName: '   ', locale: 42, timezone: 'x'.repeat(100) },
        { displayName: 'Fallback', locale: 'en-US', timezone: 'UTC' }
      )
    ).toEqual({ displayName: 'Fallback', locale: 'en-US', timezone: 'x'.repeat(64) })
  })
})

describe('contact domain', () => {
  it('starts empty for a principal with no contact row', async () => {
    const service = new ContactService(new MemoryContactStore())
    await expect(service.get(context(), 'user-1')).resolves.toEqual({ email: '', phone: '', website: '' })
  })

  it('allows clearing a field with an empty string', () => {
    expect(
      normalizeContact(
        { email: '', phone: ' 123 ', website: 'https://example.com' },
        { email: 'old@example.com', phone: '', website: '' }
      )
    ).toEqual({ email: '', phone: '123', website: 'https://example.com' })
  })
})
