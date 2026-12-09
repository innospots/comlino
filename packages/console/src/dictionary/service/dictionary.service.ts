/**
 * Dictionary definitions and tenant overrides.
 */
import { randomUUID } from 'node:crypto'
import {
  AuthorizationError,
  ConflictError,
  type AuthorizationContext,
  type ExecutionContext
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import { DictionaryEntity, DictionaryItemEntity } from '../domain/entity/index.js'

/** Safe dictionary view with active items. */
export interface DictionaryView {
  id: string
  namespace: string
  code: string
  labelKey: string
  scopeKey: string
  status: string
  items: Array<{ id: string; value: string; labelI18n: Record<string, string>; sortOrder: number; status: string }>
}

/**
 * Dictionary definitions come from contributions; values may be overridden per
 * tenant. User-editable values never change the stable dictionary code.
 */
export class DictionaryService {
  constructor(
    private readonly options: {
      applicationId: string
      db: DatabaseService
      snapshot: ContributionSnapshot
    }
  ) {
  }

  /** Synchronize system dictionary definitions and items. */
  async sync(): Promise<{ inserted: number; updated: number }> {
    return this.options.db.transaction(this.systemContext(), async (em) => {
      let inserted = 0
      let updated = 0
      const activeKeys = new Set(
        this.options.snapshot.dictionaries.map((definition) => `${definition.namespace}.${definition.code}`)
      )
      for (const definition of this.options.snapshot.dictionaries) {
        const existing = await em.findOne(DictionaryEntity, {
          applicationId: this.options.applicationId,
          scopeKey: 'app',
          namespace: definition.namespace,
          code: definition.code
        } as never)
        let dictionary = existing
        if (!dictionary) {
          dictionary = em.create(DictionaryEntity, {
            applicationId: this.options.applicationId,
            scopeKey: 'app',
            namespace: definition.namespace,
            code: definition.code,
            labelKey: definition.labelKey,
            status: 'ACTIVE',
            system: true
          } as never)
          em.persist(dictionary)
          inserted++
        } else {
          dictionary.labelKey = definition.labelKey
          dictionary.status = 'ACTIVE'
          dictionary.system = true
          updated++
        }
        const existingItems = await em.find(DictionaryItemEntity, { dictionaryId: dictionary.dictionaryId } as never)
        const byValue = new Map(existingItems.map((item) => [item.value, item]))
        const declaredValues = new Set(definition.items.map((item) => item.value))
        for (const item of definition.items) {
          const active = item.status !== 'inactive'
          const existingItem = byValue.get(item.value)
          if (existingItem) {
            existingItem.labelKey = item.labelKey
            existingItem.sortOrder = item.sortOrder ?? existingItem.sortOrder
            existingItem.status = active ? 'ACTIVE' : 'INACTIVE'
          } else {
            em.persist(
              em.create(DictionaryItemEntity, {
                dictionaryId: dictionary.dictionaryId,
                value: item.value,
                labelKey: item.labelKey,
                labelI18n: {},
                sortOrder: item.sortOrder ?? 0,
                status: active ? 'ACTIVE' : 'INACTIVE'
              } as never)
            )
          }
        }
        for (const item of existingItems) {
          if (!declaredValues.has(item.value)) item.status = 'INACTIVE'
        }
      }
      const systemDictionaries = await em.find(DictionaryEntity, {
        applicationId: this.options.applicationId,
        scopeKey: 'app',
        system: true
      } as never)
      for (const dictionary of systemDictionaries) {
        if (!activeKeys.has(`${dictionary.namespace}.${dictionary.code}`)) dictionary.status = 'DISABLED'
      }
      await em.flush()
      return { inserted, updated }
    })
  }

  /** List application and optional tenant dictionaries. */
  async list(tenantId?: string): Promise<DictionaryView[]> {
    const scopeKey = tenantId ? `tenant:${tenantId}` : 'app'
    const dictionaries = await this.options.db.withEntityManager((em) =>
      em.find(DictionaryEntity, {
        applicationId: this.options.applicationId,
        status: 'ACTIVE',
        $or: [{ scopeKey: 'app' }, { scopeKey }]
      } as never, { orderBy: { namespace: 'asc', code: 'asc' } as never })
    )
    const selected = new Map<string, DictionaryEntity>()
    for (const dictionary of dictionaries) {
      const key = `${dictionary.namespace}.${dictionary.code}`
      const current = selected.get(key)
      if (!current || dictionary.scopeKey === scopeKey) selected.set(key, dictionary)
    }
    const result: DictionaryView[] = []
    for (const dictionary of selected.values()) {
      const items = await this.options.db.withEntityManager((em) =>
        em.find(DictionaryItemEntity, { dictionaryId: dictionary.dictionaryId, status: 'ACTIVE' } as never, {
          orderBy: { sortOrder: 'asc' } as never
        })
      )
      result.push({
        id: dictionary.dictionaryId,
        namespace: dictionary.namespace,
        code: dictionary.code,
        labelKey: dictionary.labelKey,
        scopeKey: dictionary.scopeKey,
        status: dictionary.status,
        items: items.map((item) => ({
          id: item.dictionaryItemId,
          value: item.value,
          labelI18n: item.labelI18n,
          sortOrder: item.sortOrder,
          status: item.status
        }))
      })
    }
    return result
  }

  /** Replace items for a non-system dictionary. */
  async setItems(input: {
    tenantId?: string
    namespace: string
    code: string
    labelKey?: string
    items: Array<{ value: string; labelI18n: Record<string, string>; sortOrder?: number }>
    /** Caller identity and selected scope; the write is bounded by it. */
    actor: AuthorizationContext
  }): Promise<{ id: string }> {
    if (!Array.isArray(input.items)) {
      throw new ConflictError(undefined, { reason: 'dictionary items must be an array' })
    }
    const values = new Set<string>()
    for (const item of input.items) {
      if (!item.value) throw new ConflictError(undefined, { reason: 'dictionary value is required' })
      if (values.has(item.value)) throw new ConflictError(undefined, { reason: `duplicate dictionary value ${item.value}` })
      if (!item.labelI18n || typeof item.labelI18n !== 'object' || Array.isArray(item.labelI18n)) {
        throw new ConflictError(undefined, { reason: 'dictionary labelI18n must be an object' })
      }
      values.add(item.value)
    }
    // `system.dictionary:manage` is tenant-scoped, so the caller administers its
    // own tenant. Falling back to `app` would let one tenant rewrite the
    // dictionary every other tenant reads.
    const callerScope = input.actor.scope
    const callerTenant = 'tenantId' in callerScope ? callerScope.tenantId : undefined
    if (input.tenantId === undefined) {
      if (callerScope.type !== 'system' && callerScope.type !== 'platform') {
        throw new AuthorizationError(undefined, { reason: 'application dictionary requires a system grant' })
      }
    } else if (callerTenant === undefined || callerTenant !== input.tenantId) {
      throw new AuthorizationError(undefined, { reason: 'tenant scope must match the selected tenant' })
    }
    const scopeKey = input.tenantId ? `tenant:${input.tenantId}` : 'app'
    return this.options.db.transaction(this.systemContext(), async (em) => {
      let dictionary = await em.findOne(DictionaryEntity, {
        applicationId: this.options.applicationId,
        scopeKey,
        namespace: input.namespace,
        code: input.code
      } as never)
      if (!dictionary) {
        dictionary = em.create(DictionaryEntity, {
          applicationId: this.options.applicationId,
          scopeKey,
          namespace: input.namespace,
          code: input.code,
          labelKey: input.labelKey ?? `${input.namespace}.${input.code}`,
          status: 'ACTIVE',
          system: false,
          createdBy: input.actor.principal.id,
          updatedBy: input.actor.principal.id
        } as never)
        em.persist(dictionary)
      } else if (dictionary.system) {
        throw new ConflictError(undefined, { reason: 'system dictionary values are managed by sync' })
      }
      await em.nativeDelete(DictionaryItemEntity, { dictionaryId: dictionary.dictionaryId } as never)
      for (const item of input.items) {
        em.persist(
          em.create(DictionaryItemEntity, {
            dictionaryId: dictionary.dictionaryId,
            value: item.value,
            labelI18n: item.labelI18n,
            sortOrder: item.sortOrder ?? 0,
            status: 'ACTIVE'
          } as never)
        )
      }
      await em.flush()
      return { id: dictionary.dictionaryId }
    })
  }

  private systemContext(): ExecutionContext {
    return {
      applicationId: this.options.applicationId,
      realm: 'portal',
      requestId: randomUUID(),
      traceId: randomUUID(),
      executionId: randomUUID(),
      principal: { id: 'system', kind: 'system' },
      actor: { id: 'system', kind: 'system' },
      scope: { type: 'system' },
      locale: 'en-US',
      timezone: 'UTC'
    }
  }
}
