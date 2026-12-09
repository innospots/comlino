/**
 * Resource catalog synchronization.
 *
 * Resources come from frozen contributions; missing resources become INACTIVE while
 * historic grants remain recorded but stop taking effect.
 */
import { randomUUID } from 'node:crypto'
import type { Realm } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import { ResourceEntity } from '../domain/entity/resource.entity.js'

/** Safe resource catalog view. */
export interface ResourceView {
  id: string
  code: string
  labelKey: string
  scopeType: string
  ownerExtension: string
  status: string
  revision: string
}

/**
 * Synchronize the resource catalog from the frozen contribution snapshot.
 * Missing resources are marked INACTIVE, never deleted: existing role grants
 * remain recorded but stop taking effect. New resources start with no grants.
 */
export class ResourceService {
  constructor(
    private readonly options: {
      applicationId: string
      realm: Realm
      db: DatabaseService
      snapshot: ContributionSnapshot
      /** Called after a successful catalog sync so authorization caches can refresh. */
      onSynced?: () => void
    }
  ) {
  }

  /** Synchronize resources from the frozen contribution snapshot. */
  async sync(revision = `rev-${Date.now()}`): Promise<{ inserted: number; updated: number; deactivated: number }> {
    const result = await this.options.db.transaction(this.systemContext(), async (em) => {
      let inserted = 0
      let updated = 0
      let deactivated = 0
      const activeCodes = new Set(this.options.snapshot.resources.map((resource) => resource.code))
      for (const resource of this.options.snapshot.resources) {
        const existing = await em.findOne(ResourceEntity, {
          applicationId: this.options.applicationId,
          realm: this.options.realm,
          code: resource.code
        } as never)
        if (existing) {
          existing.labelKey = resource.labelKey
          existing.scopeType = resource.scope
          existing.ownerExtension = resource.owner.extensionId
          existing.targets = [...resource.targets]
          existing.status = 'ACTIVE'
          existing.revision = revision
          updated++
        } else {
          const entity = em.create(ResourceEntity, {
            applicationId: this.options.applicationId,
            realm: this.options.realm,
            code: resource.code,
            labelKey: resource.labelKey,
            scopeType: resource.scope,
            ownerExtension: resource.owner.extensionId,
            targets: [...resource.targets],
            status: 'ACTIVE',
            revision
          } as never)
          em.persist(entity)
          inserted++
        }
      }
      const existingRows = await em.find(ResourceEntity, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        status: 'ACTIVE'
      } as never)
      for (const row of existingRows) {
        if (!activeCodes.has(row.code) && row.status === 'ACTIVE') {
          row.status = 'INACTIVE'
          deactivated++
        }
      }
      await em.flush()
      return { inserted, updated, deactivated }
    })
    this.options.onSynced?.()
    return result
  }

  /** List the resource catalog for this application/realm. */
  async list(): Promise<ResourceView[]> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(ResourceEntity, { applicationId: this.options.applicationId, realm: this.options.realm } as never, {
        orderBy: { code: 'asc' } as never
      })
    )
    return rows.map((row) => this.toView(row))
  }

  /** Find one resource by code. */
  async find(code: string): Promise<ResourceView | undefined> {
    const row = await this.options.db.withEntityManager((em) =>
      em.findOne(ResourceEntity, { applicationId: this.options.applicationId, realm: this.options.realm, code } as never)
    )
    return row ? this.toView(row) : undefined
  }

  /** Check whether a resource is active. */
  async isActive(code: string): Promise<boolean> {
    const row = await this.options.db.withEntityManager((em) =>
      em.findOne(ResourceEntity, { applicationId: this.options.applicationId, realm: this.options.realm, code } as never)
    )
    return row?.status === 'ACTIVE'
  }

  /** List active resource codes. */
  async resourceCodes(): Promise<string[]> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(ResourceEntity, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
        status: 'ACTIVE'
      } as never)
    )
    return rows.map((row) => row.code).sort()
  }

  private toView(row: ResourceEntity): ResourceView {
    return {
      id: row.resourceId,
      code: row.code,
      labelKey: row.labelKey,
      scopeType: row.scopeType,
      ownerExtension: row.ownerExtension,
      status: row.status,
      revision: row.revision
    }
  }

  private systemContext() {
    return {
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      requestId: randomUUID(),
      traceId: randomUUID(),
      executionId: randomUUID(),
      principal: { id: 'system', kind: 'system' as const },
      actor: { id: 'system', kind: 'system' as const },
      scope: { type: 'system' as const },
      locale: 'en-US',
      timezone: 'UTC'
    }
  }
}
