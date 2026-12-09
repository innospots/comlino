import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { PactorResourceLoader, filterPage } from '@comlino/web'

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))

/** Directories holding shipped page DSL, relative to the repository root. */
const PAGE_ROOTS = [
  'packages/ui-console/yaml/pages',
  'packages/ui-admin/yaml/pages',
  'packages/ui-portal/yaml/pages',
  'packages/ui-shared/yaml/pages',
  'examples/admin-portal/apps/admin/src/server/yaml/pages',
  'examples/admin-portal/apps/portal/src/server/yaml/pages'
]

function yamlFiles(directory: string): string[] {
  const result: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current)) {
      const path = join(current, entry)
      if (statSync(path).isDirectory()) walk(path)
      else if (/\.ya?ml$/.test(path)) result.push(path)
    }
  }
  walk(directory)
  return result.sort()
}

/**
 * Keys Pactor accepts on a DSL node or action (`pactor:dsl-node` /
 * `pactor:action-config`, both `additionalProperties: false`).
 */
const NODE_KEYS = new Set(['id', 'type', 'component', 'props', 'children', 'events', 'permission', 'when'])
const ACTION_KEYS = new Set(['id', 'action', 'params', 'condition', 'permission'])

interface Violation {
  where: string
  key: string
}

/**
 * Walk the structural parts of a page and collect keys Pactor would reject.
 *
 * Only objects that are actually DSL nodes or actions are checked; `props`,
 * `state` and `dataSources` are free-form payloads, and the client never
 * validates their inner keys against the node schema.
 */
function unknownKeys(document: unknown, where: string): Violation[] {
  const violations: Violation[] = []

  const visitAction = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visitAction(item, `${path}[${index}]`))
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (typeof record.action !== 'string') return
    for (const key of Object.keys(record)) {
      if (!ACTION_KEYS.has(key)) violations.push({ where: path, key })
    }
    // Only control-flow actions embed more actions; a `setState` param is data.
    const params = record.params as Record<string, unknown> | undefined
    if (params) {
      for (const key of ['then', 'else', 'actions']) {
        if (params[key] !== undefined) visitAction(params[key], `${path}.params.${key}`)
      }
    }
  }

  const visitNode = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visitNode(item, `${path}[${index}]`))
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    if (typeof record.type !== 'string' && typeof record.component !== 'string') return
    for (const key of Object.keys(record)) {
      if (!NODE_KEYS.has(key)) violations.push({ where: path, key })
    }
    visitNode(record.children, `${path}.children`)
    if (record.events && typeof record.events === 'object') {
      for (const [event, actions] of Object.entries(record.events as Record<string, unknown>)) {
        visitAction(actions, `${path}.events.${event}`)
      }
    }
    // `overlay.open` embeds a subtree in `params.overlay.content`.
    const props = record.props as Record<string, unknown> | undefined
    const overlay = props?.overlay as Record<string, unknown> | undefined
    if (overlay?.content) visitNode(overlay.content, `${path}.props.overlay.content`)
  }

  const page = document as Record<string, unknown>
  visitNode(page.body, `${where}.body`)
  if (Array.isArray(page.children)) visitNode(page.children, `${where}.children`)
  if (page.components && typeof page.components === 'object') {
    for (const [name, definition] of Object.entries(page.components as Record<string, unknown>)) {
      visitNode(definition, `${where}.components.${name}`)
    }
  }
  if (page.actions && typeof page.actions === 'object') {
    for (const [name, action] of Object.entries(page.actions as Record<string, unknown>)) {
      visitAction(action, `${where}.actions.${name}`)
    }
  }
  // Page-level `access` is authorized by the host before serialization.
  if ('access' in page) violations.push({ where: `${where}.access`, key: 'access' })
  return violations
}

/** Every resource code any page references, so the filter keeps everything. */
function referencedResources(document: unknown): Set<string> {
  const codes = new Set<string>()
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>
    const access = record.access as { resource?: unknown } | undefined
    if (typeof access?.resource === 'string') codes.add(access.resource)
    for (const child of Object.values(record)) visit(child)
  }
  // Any code the page mentions is granted, including `access.requests` routes.
  visit(document)
  return codes
}

describe('shipped page DSL survives client validation after filtering', () => {
  it('emits only Pactor node/action keys with every permission granted', () => {
    const files = PAGE_ROOTS.flatMap((root) => {
      const directory = join(repoRoot, root)
      try {
        return yamlFiles(directory).map((file) => ({ file, directory }))
      } catch {
        return []
      }
    })
    expect(files.length).toBeGreaterThan(10)

    const failures: string[] = []
    for (const { file } of files) {
      const document = parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      const permissions = referencedResources(document)
      const { page } = filterPage(document, {
        permissions,
        // Every route resolves to a resource the page itself mentions, so the
        // filter keeps the node and only the key strip is exercised.
        routeAccess: () => ({ type: 'public' })
      })
      const violations = unknownKeys(page, file.replace(repoRoot, ''))
      for (const violation of violations) failures.push(`${violation.where}: unexpected key "${violation.key}"`)
    }
    expect(failures).toEqual([])
  })

  it('never leaks the host access key', () => {
    const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
    const leaks: string[] = []
    for (const root of ['packages/ui-console/yaml', 'packages/ui-admin/yaml']) {
      const directory = join(repoRoot, root)
      for (const file of yamlFiles(join(directory, 'pages'))) {
        const raw = readFileSync(file, 'utf8')
        if (!raw.includes('\naccess:') && !raw.includes('\n  access:')) continue
        const document = parse(raw) as Record<string, unknown>
        const { page } = filterPage(document, {
          permissions: referencedResources(document),
          routeAccess: () => ({ type: 'public' })
        })
        if (JSON.stringify(page).includes('"access"')) leaks.push(file)
      }
      void loader
    }
    expect(leaks).toEqual([])
  })
})
