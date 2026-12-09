import { describe, expect, it } from 'vitest'
import type { AuthorizationContext } from '@comlino/base'
import {
  ContactCodes,
  ContactService,
  normalize,
  normalizeContact,
  PreferenceCodes,
  PreferenceService,
  ProfileAdminService,
  type ContactEntity,
  type ContactModel,
  type ContactStore,
  type PreferenceAdminRepository,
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

  it('rejects invalid locale/timezone with module status codes', async () => {
    const service = new PreferenceService(new MemoryPreferenceStore())
    await expect(service.update(context(), 'user-1', { locale: 'bad_locale' })).rejects.toMatchObject({
      status: { code: PreferenceCodes.INVALID_LOCALE.code }
    })
    await expect(
      service.update(context(), 'user-1', { timezone: 'Not/AZone' })
    ).rejects.toMatchObject({ status: { code: PreferenceCodes.INVALID_TIMEZONE.code } })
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

describe('admin preference read model', () => {
  it('maps cross-tenant entities to a realm-neutral read model', async () => {
    const entity = {
      tenantId: 'tenant-1',
      principalId: 'user-1',
      displayName: 'Alice',
      locale: 'zh-CN',
      timezone: 'Asia/Shanghai',
      updatedAt: new Date('2026-12-09T00:00:00.000Z')
    } as PreferenceEntity
    const repository = {
      list: async () => ({ items: [entity], total: 1 }),
      find: async () => entity
    } as unknown as PreferenceAdminRepository
    const service = new ProfileAdminService(repository)

    const page = await service.list(context(), { page: 1, pageSize: 20 })
    expect(page.total).toBe(1)
    expect(page.items[0]).toMatchObject({
      tenantId: 'tenant-1',
      principalId: 'user-1',
      displayName: 'Alice'
    })
    expect(page.items[0]?.updatedAt).toBeInstanceOf(Date)

    await expect(service.get(context(), 'tenant-1', 'user-1')).resolves.toMatchObject({
      displayName: 'Alice',
      locale: 'zh-CN'
    })
  })
})

describe('contact domain', () => {
  it('starts empty for a principal with no contact row', async () => {
    const service = new ContactService(new MemoryContactStore())
    await expect(service.get(context(), 'user-1')).resolves.toEqual({ email: '', phone: '', website: '' })
  })

  it('rejects invalid email and website with module status codes', async () => {
    const service = new ContactService(new MemoryContactStore())
    await expect(service.update(context(), 'user-1', { email: 'bad' })).rejects.toMatchObject({
      status: { code: ContactCodes.INVALID_EMAIL.code }
    })
    await expect(
      service.update(context(), 'user-1', { website: 'ftp://example.com' })
    ).rejects.toMatchObject({ status: { code: ContactCodes.INVALID_WEBSITE.code } })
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
