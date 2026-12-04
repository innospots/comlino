/**
 * Dictionary definitions and tenant overrides.
 */
import { ConflictError, NotFoundError } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import { DictionaryEntity, DictionaryItemEntity } from './entity.js'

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
    return this.options.db.withEntityManager(async (em) => {
      let inserted = 0
      let updated = 0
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
          updated++
        }
        for (const item of definition.items) {
          const existingItem = await em.findOne(DictionaryItemEntity, {
            dictionaryId: dictionary.dictionaryId,
            value: item.value
          } as never)
          if (existingItem) {
            existingItem.labelKey = item.labelKey
            existingItem.sortOrder = item.sortOrder ?? existingItem.sortOrder
          } else {
            em.persist(
              em.create(DictionaryItemEntity, {
                dictionaryId: dictionary.dictionaryId,
                value: item.value,
                labelKey: item.labelKey,
                labelI18n: {},
                sortOrder: item.sortOrder ?? 0,
                status: item.status === 'inactive' ? 'INACTIVE' : 'ACTIVE'
              } as never)
            )
          }
        }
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
        $or: [{ scopeKey: 'app' }, { scopeKey }]
      } as never, { orderBy: { namespace: 'asc', code: 'asc' } as never })
    )
    const result: DictionaryView[] = []
    const seen = new Set<string>()
    for (const dictionary of dictionaries) {
      const key = `${dictionary.namespace}.${dictionary.code}`
      if (seen.has(key) && dictionary.scopeKey !== scopeKey) continue
      seen.add(key)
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
    actorId?: string
  }): Promise<{ id: string }> {
    const scopeKey = input.tenantId ? `tenant:${input.tenantId}` : 'app'
    return this.options.db.withEntityManager(async (em) => {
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
          createdBy: input.actorId ?? 'system',
          updatedBy: input.actorId ?? 'system'
        } as never)
        em.persist(dictionary)
      } else if (dictionary.system) {
        throw new ConflictError(undefined, { reason: 'system dictionary values are managed by sync' })
      }
      await em.nativeDelete(DictionaryItemEntity, { dictionaryId: dictionary.dictionaryId } as never)
      for (const item of input.items) {
        if (!item.value) throw new ConflictError(undefined, { reason: 'dictionary value is required' })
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

  /** Reserved operation; currently validates that the tenant override exists. */
  async moveTenantOverride(input: { tenantId: string; namespace: string; code: string }): Promise<void> {
    const source = await this.options.db.withEntityManager((em) =>
      em.findOne(DictionaryEntity, {
        applicationId: this.options.applicationId,
        scopeKey: `tenant:${input.tenantId}`,
        namespace: input.namespace,
        code: input.code
      } as never)
    )
    if (!source) throw new NotFoundError()
  }
}
