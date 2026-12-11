/**
 * Navigation synchronization and filtering.
 *
 * Default entries come from contributions; label/order/enabled overrides survive
 * sync. Visibility is filtered by IAM effective resource codes.
 */
import { randomUUID } from 'node:crypto'
import { ConflictError, NotFoundError, buildTree, type ExecutionContext, type TreeNode } from '@comlino/base'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import type { NavigationBase } from '../domain/entity/index.js'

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

/** Editable navigation override fields. */
export interface NavigationUpdateInput {
  labelOverride?: string
  sortOrder?: number
  enabled?: boolean
  parentCode?: string | null
}

/**
 * Navigation is a projection of declared defaults plus editable overrides.
 * Menus never grant permissions; visibility is filtered by effective resources.
 */
export class NavigationService {
  private readonly entity: typeof NavigationBase
  private readonly rows: BoundaryRepository<NavigationBase>
  constructor(
    private readonly options: {
      applicationId: string
      realm: 'admin' | 'portal'
      entity: typeof NavigationBase
      db: DatabaseService
      snapshot: ContributionSnapshot
    }
  ) {
    this.entity = options.entity
    this.rows = options.db.boundaryRepository(options.entity, { applicationId: options.applicationId })
  }

  /** Sync declared navigation; existing label/order/enabled overrides survive. */
  async sync(): Promise<{ inserted: number; updated: number }> {
    return this.options.db.transaction(this.systemContext(), async () => {
      const declared = this.options.snapshot.navigation.filter(
        (entry) => !entry.targets || entry.targets.includes(this.options.realm)
      )
      const activeCodes = new Set(declared.map((entry) => entry.code))
      const entities = new Map<string, NavigationBase>()
      let inserted = 0
      let updated = 0
      for (const entry of declared) {
        const existing = await this.rows.findOne({ code: entry.code })
        if (existing) {
          await this.rows.nativeUpdate({ code: entry.code }, {
            ...(existing.labelOverride ? {} : { labelKey: entry.labelKey }),
            icon: entry.icon,
            path: entry.path,
            pageId: entry.pageId,
            resourceKey: entry.resource,
            ...(existing.system
              ? { sortOrder: entry.sortOrder ?? existing.sortOrder, enabled: true }
              : {})
          })
          entities.set(entry.code, existing)
          updated++
        } else {
          const entity = await this.rows.create({
            code: entry.code,
            labelKey: entry.labelKey,
            icon: entry.icon,
            path: entry.path,
            pageId: entry.pageId,
            resourceKey: entry.resource,
            sortOrder: entry.sortOrder ?? 0,
            enabled: true,
            system: true
          })
          entities.set(entry.code, entity)
          inserted++
        }
      }
      for (const entry of declared) {
        const entity = entities.get(entry.code)
        if (!entity || !entity.system) continue
        const parent = entry.parentCode ? entities.get(entry.parentCode) : undefined
        await this.rows.nativeUpdate({ code: entry.code }, { parentId: parent?.navigationId })
      }
      const all = await this.rows.find()
      for (const row of all) {
        if (row.system && !activeCodes.has(row.code)) {
          await this.rows.nativeUpdate({ code: row.code }, { enabled: false })
        }
      }
      return { inserted, updated }
    })
  }

  /** List navigation rows. */
  async list(): Promise<NavigationNode[]> {
    const rows = await this.rows.find(undefined, { orderBy: { sortOrder: 'asc' } })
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
  async update(code: string, input: NavigationUpdateInput): Promise<void> {
    await this.options.db.transaction(this.systemContext(), async () => {
      const row = await this.rows.findOne({ code })
      if (!row) throw new NotFoundError()
      const patch: Record<string, unknown> = { system: false }
      if (input.labelOverride !== undefined) patch.labelOverride = input.labelOverride
      if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder
      if (input.enabled !== undefined) patch.enabled = input.enabled
      if (input.parentCode !== undefined) {
        if (input.parentCode === null) {
          patch.parentId = undefined
        } else {
          let parent = await this.rows.findOne({ code: input.parentCode })
          if (!parent) throw new NotFoundError()
          const seen = new Set<string>([row.navigationId])
          while (parent.parentId) {
            if (seen.has(parent.navigationId)) throw new ConflictError(undefined, { reason: 'navigation parent cycle' })
            seen.add(parent.navigationId)
            const next = await this.rows.findOne({ navigationId: parent.parentId })
            if (!next) break
            parent = next
          }
          if (seen.has(parent.navigationId)) throw new ConflictError(undefined, { reason: 'navigation parent cycle' })
          patch.parentId = parent.navigationId
        }
      }
      await this.rows.nativeUpdate({ code }, patch)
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

  private toNode(row: NavigationBase): NavigationNode {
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
