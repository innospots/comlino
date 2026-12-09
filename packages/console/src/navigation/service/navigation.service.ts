/**
 * Navigation synchronization and filtering.
 *
 * Default entries come from contributions; label/order/enabled overrides survive
 * sync. Visibility is filtered by IAM effective resource codes.
 */
import { randomUUID } from 'node:crypto'
import { ConflictError, NotFoundError, buildTree, type ExecutionContext, type TreeNode } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import { AdminNavigationEntity, PortalNavigationEntity, type NavigationBase } from '../domain/entity/index.js'

/** Navigation tree node returned to callers. */
export interface NavigationNode {
  id: string
  code: string
  labelKey: string
  label?: string
  icon?: string
  path?: string
  pageId?: string
  resourceKey?: string
  sortOrder: number
  enabled: boolean
  parentId?: string
  children?: NavigationNode[]
}

type NavEntity = typeof AdminNavigationEntity | typeof PortalNavigationEntity

/**
 * Navigation is a projection of declared defaults plus editable overrides.
 * Menus never grant permissions; visibility is filtered by effective resources.
 */
export class NavigationService {
  private readonly entity: NavEntity
  constructor(
    private readonly options: {
      applicationId: string
      realm: 'admin' | 'portal'
      db: DatabaseService
      snapshot: ContributionSnapshot
    }
  ) {
    this.entity = (options.realm === 'admin' ? AdminNavigationEntity : PortalNavigationEntity) as NavEntity
  }

  /** Sync declared navigation; existing label/order/enabled overrides survive. */
  async sync(): Promise<{ inserted: number; updated: number }> {
    return this.options.db.transaction(this.systemContext(), async (em) => {
      const declared = this.options.snapshot.navigation.filter(
        (entry) => !entry.targets || entry.targets.includes(this.options.realm)
      )
      const activeCodes = new Set(declared.map((entry) => entry.code))
      const entities = new Map<string, AdminNavigationEntity | PortalNavigationEntity>()
      let inserted = 0
      let updated = 0
      for (const entry of declared) {
        const existing = await em.findOne(this.entity, { applicationId: this.options.applicationId, code: entry.code } as never)
        if (existing) {
          if (!existing.labelOverride) existing.labelKey = entry.labelKey
          existing.icon = entry.icon
          existing.path = entry.path
          existing.pageId = entry.pageId
          existing.resourceKey = entry.resource
          if (existing.system) {
            existing.sortOrder = entry.sortOrder ?? existing.sortOrder
            existing.enabled = true
          }
          entities.set(entry.code, existing)
          updated++
        } else {
          const entity = em.create(this.entity, {
            applicationId: this.options.applicationId,
            code: entry.code,
            labelKey: entry.labelKey,
            icon: entry.icon,
            path: entry.path,
            pageId: entry.pageId,
            resourceKey: entry.resource,
            sortOrder: entry.sortOrder ?? 0,
            enabled: true,
            system: true
          } as never)
          em.persist(entity)
          entities.set(entry.code, entity)
          inserted++
        }
      }
      for (const entry of declared) {
        const entity = entities.get(entry.code)
        if (!entity || !entity.system) continue
        entity.parentId = entry.parentCode ? entities.get(entry.parentCode)?.navigationId : undefined
      }
      const all = await em.find(this.entity, { applicationId: this.options.applicationId } as never)
      for (const row of all) {
        if (row.system && !activeCodes.has(row.code)) row.enabled = false
      }
      await em.flush()
      return { inserted, updated }
    })
  }

  /** List navigation rows. */
  async list(): Promise<NavigationNode[]> {
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(this.entity, { applicationId: this.options.applicationId } as never, {
        orderBy: { sortOrder: 'asc' } as never
      })
    )
    return rows.map((row) => this.toNode(row))
  }

  /** Return a tree filtered by the caller's effective resource set. */
  async visible(allowedResources: ReadonlySet<string>): Promise<NavigationNode[]> {
    const nodes = (await this.list()).filter(
      (node) => node.enabled && (!node.resourceKey || allowedResources.has(node.resourceKey))
    )
    const byId = new Map(nodes.map((node) => [node.id, node]))
    // Drop nodes whose parent is hidden.
    const visible = nodes.filter((node) => !node.parentId || byId.has(node.parentId))
    const tree = buildTree(visible as unknown as Array<{ id: string; parentId?: string }>)
    return tree.map((node) => this.withChildren(node.value as unknown as NavigationNode, byId))
  }

  /** Update presentation/override fields for one navigation entry. */
  async update(code: string, input: { labelOverride?: string; sortOrder?: number; enabled?: boolean; parentCode?: string | null }): Promise<void> {
    await this.options.db.withEntityManager(async (em) => {
      const row = await em.findOne(this.entity, { applicationId: this.options.applicationId, code } as never)
      if (!row) throw new NotFoundError()
      if (input.labelOverride !== undefined) row.labelOverride = input.labelOverride
      if (input.sortOrder !== undefined) row.sortOrder = input.sortOrder
      if (input.enabled !== undefined) row.enabled = input.enabled
      if (input.parentCode !== undefined) {
        if (input.parentCode === null) {
          row.parentId = undefined
        } else {
          let parent: AdminNavigationEntity | PortalNavigationEntity | null = await em.findOne(
            this.entity,
            { applicationId: this.options.applicationId, code: input.parentCode } as never
          )
          if (!parent) throw new NotFoundError()
          const seen = new Set<string>([row.navigationId])
          while (parent.parentId) {
            if (seen.has(parent.navigationId)) throw new ConflictError(undefined, { reason: 'navigation parent cycle' })
            seen.add(parent.navigationId)
            const next: AdminNavigationEntity | PortalNavigationEntity | null = await em.findOne(
              this.entity,
              { navigationId: parent.parentId } as never
            )
            if (!next) break
            parent = next
          }
          if (seen.has(parent.navigationId)) throw new ConflictError(undefined, { reason: 'navigation parent cycle' })
          row.parentId = parent.navigationId
        }
      }
      row.system = false
      await em.flush()
    })
  }

  private systemContext(): ExecutionContext {
    return {
      applicationId: this.options.applicationId,
      realm: this.options.realm,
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

  private withChildren(node: NavigationNode, byId: Map<string, NavigationNode>): NavigationNode {
    const nodeId = node.id
    const children = [...byId.values()].filter((child) => child.parentId === nodeId)
    return children.length ? { ...node, children: children.map((child) => this.withChildren(child, byId)) } : { ...node }
  }

  private toNode(row: AdminNavigationEntity | PortalNavigationEntity): NavigationNode {
    return {
      id: row.navigationId,
      code: row.code,
      labelKey: row.labelKey,
      label: row.labelOverride,
      icon: row.icon,
      path: row.path,
      pageId: row.pageId,
      resourceKey: row.resourceKey,
      sortOrder: row.sortOrder,
      enabled: row.enabled,
      parentId: row.parentId
    } as NavigationNode
  }
}
