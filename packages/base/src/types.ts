/** 同时接受同步值和异步结果。 */
export type MaybePromise<T> = T | Promise<T>
/** 表示允许为 null 的值。 */
export type Nullable<T> = T | null

/** Explicit mapper between persistence entities and safe DTOs. */
export interface Mapper<Entity, Dto> {
  toDto(entity: Entity): Dto
  toEntity?(dto: Partial<Dto>): Partial<Entity>
}

/** Codec for JSON columns with versioned, validated encoding. */
export interface Codec<T> {
  encode(value: T): unknown
  decode(value: unknown): T
}

/** 只包含资源标识的请求。 */
export interface IdRequest {
  id: string
}

/** 树节点，value 保存原始数据。 */
export interface TreeNode<T> {
  value: T
  children: TreeNode<T>[]
}

/** 选项值及其本地化标签键。 */
export interface SelectOption<V = string> {
  value: V
  labelKey: string
  disabled?: boolean
}

/** Convert a flat parent-id list into a tree, rejecting cycles. */
export function buildTree<T extends { id: string; parentId?: string | null }>(items: ReadonlyArray<T>): TreeNode<T>[] {
  const nodes = new Map<string, TreeNode<T>>()
  for (const item of items) {
    if (nodes.has(item.id)) throw new Error(`Duplicate tree node: ${item.id}`)
    nodes.set(item.id, { value: item, children: [] })
  }
  const roots: TreeNode<T>[] = []
  for (const item of items) {
    const node = nodes.get(item.id)!
    if (item.parentId && item.parentId === item.id) throw new Error(`Tree node cannot be its own parent: ${item.id}`)
    if (item.parentId) {
      const parent = nodes.get(item.parentId)
      if (parent) parent.children.push(node)
      else roots.push(node)
    } else {
      roots.push(node)
    }
  }
  // Cycle detection: walking up from every node must terminate at a root.
  for (const item of items) {
    let cursor: string | null | undefined = item.parentId
    const seen = new Set<string>([item.id])
    while (cursor) {
      if (seen.has(cursor)) throw new Error(`Tree contains a cycle at ${cursor}`)
      seen.add(cursor)
      cursor = nodes.get(cursor)?.value.parentId
    }
  }
  return roots
}
