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
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import { DictionaryEntity } from '../domain/entity/index.js'

/** Safe dictionary view with active items. */
export interface DictionaryView {
  id: string
  namespace: string
  code: string
  labelKey: string
  scopeKey: string
  status: string
  items: Array<{ id: string; value: string; labelI18n: Record<string, string>; labelKey?: string; sortOrder: number; status: string }>
}

/**
 * Dictionary definitions come from contributions; values may be overridden per
 * tenant. User-editable values never change the stable dictionary code.
 */
type DictionaryItem = DictionaryView['items'][number]

export class DictionaryService {
  private readonly dictionaries: BoundaryRepository<DictionaryEntity>

  constructor(
    private readonly options: {
      applicationId: string
      db: DatabaseService
      snapshot: ContributionSnapshot
    }
  ) {
    this.dictionaries = options.db.boundaryRepository(DictionaryEntity, { applicationId: options.applicationId })
  }

  /** Synchronize system dictionary definitions and items. */
  async sync(): Promise<{ inserted: number; updated: number }> {
    return this.options.db.transaction(this.systemContext(), async () => {
      let inserted = 0
      let updated = 0
      const activeKeys = new Set(
        this.options.snapshot.dictionaries.map((definition) => `${definition.namespace}.${definition.code}`)
      )
      for (const definition of this.options.snapshot.dictionaries) {
        const existing = await this.dictionaries.findOne({
          scopeKey: 'app',
          namespace: definition.namespace,
          code: definition.code
        })
        if (!existing) {
          const declared = definition.items.map((item): DictionaryItem => ({
            id: randomUUID(),
            value: item.value,
            labelKey: item.labelKey,
            labelI18n: {},
            sortOrder: item.sortOrder ?? 0,
            status: item.status === 'inactive' ? 'INACTIVE' : 'ACTIVE'
          }))
          await this.dictionaries.create({
            scopeKey: 'app',
            namespace: definition.namespace,
            code: definition.code,
            labelKey: definition.labelKey,
            status: 'ACTIVE',
            system: true,
            items: JSON.stringify(declared)
          })
          inserted++
          continue
        }
        const items = JSON.parse(existing.items) as DictionaryItem[]
        const existingByValue = new Map(items.map((item) => [item.value, item]))
        const declared = definition.items.map((item): DictionaryItem => ({
          id: existingByValue.get(item.value)?.id ?? randomUUID(),
          value: item.value,
          labelKey: item.labelKey,
          labelI18n: existingByValue.get(item.value)?.labelI18n ?? {},
          sortOrder: item.sortOrder ?? existingByValue.get(item.value)?.sortOrder ?? 0,
          status: item.status === 'inactive' ? 'INACTIVE' : 'ACTIVE'
        }))
        const activeValues = new Set(declared.map(({ value }) => value))
        await this.dictionaries.nativeUpdate({ dictionaryId: existing.dictionaryId }, {
          labelKey: definition.labelKey,
          status: 'ACTIVE',
          system: true,
          items: JSON.stringify([
            ...declared,
            ...items.filter(({ value }) => !activeValues.has(value)).map((item) => ({ ...item, status: 'INACTIVE' }))
          ])
        })
        updated++
      }
      const systemDictionaries = await this.dictionaries.find({ scopeKey: 'app', system: true })
      for (const dictionary of systemDictionaries) {
        if (!activeKeys.has(`${dictionary.namespace}.${dictionary.code}`)) {
          await this.dictionaries.nativeUpdate({ dictionaryId: dictionary.dictionaryId }, { status: 'DISABLED' })
        }
      }
      return { inserted, updated }
    })
  }

  /** List application and optional tenant dictionaries. */
  async list(tenantId?: string): Promise<DictionaryView[]> {
    const scopeKey = tenantId ? `tenant:${tenantId}` : 'app'
    const dictionaries = await this.dictionaries.find(
      { status: 'ACTIVE', $or: [{ scopeKey: 'app' }, { scopeKey }] },
      { orderBy: { namespace: 'asc', code: 'asc' } }
    )
    const selected = new Map<string, DictionaryEntity>()
    for (const dictionary of dictionaries) {
      const key = `${dictionary.namespace}.${dictionary.code}`
      const current = selected.get(key)
      if (!current || dictionary.scopeKey === scopeKey) selected.set(key, dictionary)
    }
    const result: DictionaryView[] = []
    for (const dictionary of selected.values()) {
      const items = (JSON.parse(dictionary.items) as DictionaryItem[])
        .filter((item) => item.status === 'ACTIVE')
        .sort((a, b) => a.sortOrder - b.sortOrder)
      result.push({
        id: dictionary.dictionaryId,
        namespace: dictionary.namespace,
        code: dictionary.code,
        labelKey: dictionary.labelKey,
        scopeKey: dictionary.scopeKey,
        status: dictionary.status,
        items: items.map((item) => ({
          id: item.id,
          value: item.value,
          labelI18n: item.labelI18n,
          ...(item.labelKey !== undefined ? { labelKey: item.labelKey } : {}),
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
    const result = await this.options.db.transaction(this.systemContext(), async () => {
      const dictionary = await this.dictionaries.findOne({
        scopeKey,
        namespace: input.namespace,
        code: input.code
      })
      if (!dictionary) {
        const created = await this.dictionaries.create({
          scopeKey,
          namespace: input.namespace,
          code: input.code,
          labelKey: input.labelKey ?? `${input.namespace}.${input.code}`,
          status: 'ACTIVE',
          system: false,
          items: JSON.stringify(input.items.map((item): DictionaryItem => ({
            id: randomUUID(),
            value: item.value,
            labelI18n: item.labelI18n,
            sortOrder: item.sortOrder ?? 0,
            status: 'ACTIVE'
          })))
        })
        return { id: created.dictionaryId }
      }
      if (dictionary.system) {
        throw new ConflictError(undefined, { reason: 'system dictionary values are managed by sync' })
      }
      await this.dictionaries.nativeUpdate({ dictionaryId: dictionary.dictionaryId }, {
        items: JSON.stringify(input.items.map((item): DictionaryItem => ({
          id: randomUUID(),
          value: item.value,
          labelI18n: item.labelI18n,
          sortOrder: item.sortOrder ?? 0,
          status: 'ACTIVE'
        })))
      })
      return { id: dictionary.dictionaryId }
    })
    return result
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
