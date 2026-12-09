import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

/**
 * Shipped page conventions.
 *
 * The UI packages drifted: some list pages built their own header from
 * `Breadcrumb` + `Typography variant: h3` (+ an optional `Flex` for actions),
 * others used `PageHeader`; error pages hand-rolled `Text` + `Button` instead of
 * `Result`. These rules keep the shipped DSL on one shape so a page does not
 * invent its own header again.
 */

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))

const PAGE_ROOTS = [
  'packages/ui-console/yaml/pages',
  'packages/ui-admin/yaml/pages',
  'packages/ui-portal/yaml/pages',
  'packages/ui-shared/yaml/pages'
]

interface PageDoc {
  body: { type: string; children?: Array<Record<string, unknown>> }
}

function pages(): Array<{ file: string; doc: PageDoc }> {
  const result: Array<{ file: string; doc: PageDoc }> = []
  for (const rel of PAGE_ROOTS) {
    const dir = join(repoRoot, rel)
    let entries: string[]
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const entry of entries) {
      const path = join(dir, entry)
      if (!statSync(path).isFile() || !/\.ya?ml$/.test(entry)) continue
      result.push({ file: `${rel}/${entry}`, doc: parse(readFileSync(path, 'utf8')) as PageDoc })
    }
  }
  return result
}

/** Top-level node types of a page body. */
function topLevel(doc: PageDoc): string[] {
  return (doc.body.children ?? []).map((child) => String(child.type))
}

describe('shipped page conventions', () => {
  it('finds the page inventory', () => {
    expect(pages().length).toBeGreaterThan(10)
  })

  it('never hand-builds a page title from Typography', () => {
    // A `Typography variant: h3` at page level is the old ad-hoc header; the
    // standard is `PageHeader`, which also owns the action row layout.
    const offenders: string[] = []
    for (const { file, doc } of pages()) {
      for (const child of doc.body.children ?? []) {
        if (child.type !== 'Typography') continue
        const props = child.props as { variant?: unknown } | undefined
        if (props?.variant === 'h3') offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('uses PageHeader as the title block of management pages', () => {
    // Pages that render a table are management pages: they must carry a header
    // with the page title so the shell does not have to guess.
    const offenders: string[] = []
    for (const { file, doc } of pages()) {
      const types = topLevel(doc)
      if (!types.includes('Card')) continue
      if (types.includes('PageHeader')) continue
      // The login block and the error pages own their whole viewport.
      if (types.includes('Login') || types.includes('Result')) continue
      offenders.push(file)
    }
    expect(offenders).toEqual([])
  })

  it('renders status pages with the Result block', () => {
    const offenders: string[] = []
    for (const { file, doc } of pages()) {
      const id = (doc.body as { page?: unknown }) && file
      if (!/error-(404|forbidden|internal)\.page\.ya?ml$/.test(id)) continue
      if (!topLevel(doc).includes('Result')) offenders.push(file)
    }
    expect(offenders).toEqual([])
  })

  it('gates a create button by the request its handler fires', async () => {
    // A create button must declare `access.requests` for the write endpoint, so
    // the host can hide it from a caller that may only read. The endpoint still
    // authorizes independently; this keeps the UI honest.
    //
    // Exemptions are explicit: the listed endpoints are declared `authenticated`,
    // so a request-based guard would filter nothing and would only look like a
    // permission check.
    const NO_RESOURCE_ENDPOINT: Record<string, string> = {
      'POST /api/tenants': 'tenant creation is authenticated-only, not resource-gated',
      'POST /api/auth/api-keys': 'minting your own API key is authenticated-only, not resource-gated'
    }
    const offenders: string[] = []
    for (const { file, doc } of pages()) {
      for (const child of doc.body.children ?? []) {
        const children = (child.children ?? []) as Array<Record<string, unknown>>
        for (const node of children) {
          if (node.type !== 'Button') continue
          const props = node.props as { text?: unknown; submit?: unknown } | undefined
          const text = typeof props?.text === 'string' ? props.text : ''
          const events = node.events as { onClick?: Array<Record<string, unknown>> } | undefined
          const opensOverlay = (events?.onClick ?? []).some((action) => action.action === 'overlay.open')
          // A button that opens a create dialog is a write entry point.
          if (!opensOverlay || props?.submit === true) continue
          if (!/新建|创建|新增/.test(text)) continue
          if (node.access !== undefined) continue

          // Find the write request the opened dialog submits, if any.
          const writeRequests = collectRequestUrls(node).filter((url) => {
            const key = `POST ${url}`
            return !(key in NO_RESOURCE_ENDPOINT)
          })
          if (writeRequests.length > 0) offenders.push(`${file}: ${text} (${writeRequests[0]})`)
        }
      }
    }
    expect(offenders).toEqual([])
  })
})

/** Every `method: POST` request URL declared anywhere under a node. */
function collectRequestUrls(value: unknown): string[] {
  const found: string[] = []
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) visit(item)
      return
    }
    if (!node || typeof node !== 'object') return
    const record = node as Record<string, unknown>
    const params = record.params as Record<string, unknown> | undefined
    if (
      record.action === 'request' &&
      params?.method === 'POST' &&
      typeof params.url === 'string'
    ) {
      found.push(params.url)
    }
    for (const child of Object.values(record)) visit(child)
  }
  visit(value)
  return found
}
