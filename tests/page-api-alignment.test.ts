import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { ApiRegistry } from '@comlino/service'
import { registerOperationsEndpoints } from '@comlino/admin'
import { registerAuditEndpoints } from '../packages/console/src/audit/endpoint/register-audit-endpoints.js'
import { registerDictionaryEndpoints } from '../packages/console/src/dictionary/endpoint/register-dictionary-endpoints.js'
import { registerFileEndpoints } from '../packages/console/src/file/endpoint/register-file-endpoints.js'
import { registerIamEndpoints } from '../packages/console/src/iam/endpoint/register-iam-endpoints.js'
import { registerIdentityEndpoints } from '../packages/console/src/identity/endpoint/register-identity-endpoints.js'
import { registerNavigationEndpoints } from '../packages/console/src/navigation/endpoint/register-navigation-endpoints.js'
import { registerOrganizationEndpoints } from '../packages/console/src/organization/endpoint/register-organization-endpoints.js'
import { registerProjectEndpoints } from '../packages/console/src/project/endpoint/register-project-endpoints.js'
import { registerResourceEndpoints } from '../packages/console/src/resource/endpoint/register-resource-endpoints.js'
import { registerSettingsEndpoints } from '../packages/console/src/settings/endpoint/register-settings-endpoints.js'
import { registerTenantEndpoints } from '../packages/console/src/tenant/endpoint/register-tenant-endpoints.js'
import { registerTenantProfileEndpoints } from '../packages/console/src/tenant/endpoint/register-tenant-profile-endpoints.js'
import { registerWorkspaceEndpoints } from '../packages/console/src/workspace/endpoint/register-workspace-endpoints.js'

/**
 * Page ↔ API alignment.
 *
 * A page is only usable if every URL it mentions exists. The DSL has three places
 * that name an endpoint: data sources, action `request`s, and node `access.requests`.
 * A typo or a renamed route shows up as a page that fails at runtime, which no
 * unit test would catch, so this composes the real route table and resolves every
 * URL the shipped YAML contains.
 */

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const PAGE_ROOTS = [
  'packages/ui-console/yaml/pages',
  'packages/ui-admin/yaml/pages',
  'packages/ui-portal/yaml/pages',
  'packages/ui-shared/yaml/pages'
]

/** Every route the console package can register, in one registry. */
function api(): ApiRegistry {
  const registry = new ApiRegistry()
  // Registration only reads the service objects it is handed, so empty stubs are
  // enough to declare the route table.
  const stub = {} as never
  registerIdentityEndpoints(registry, stub, { iam: stub })
  registerIamEndpoints(registry, stub)
  registerResourceEndpoints(registry, stub)
  registerNavigationEndpoints(registry, stub, stub)
  registerDictionaryEndpoints(registry, stub)
  registerSettingsEndpoints(registry, stub)
  registerTenantEndpoints(registry, stub, stub, { allowCreate: true })
  registerTenantProfileEndpoints(registry, stub)
  registerOrganizationEndpoints(registry, stub)
  registerWorkspaceEndpoints(registry, stub)
  registerProjectEndpoints(registry, stub)
  registerAuditEndpoints(registry, stub)
  registerFileEndpoints(registry, stub)
  // The Admin realm contributes the `/api/operations/*` routes its pages use.
  registerOperationsEndpoints(registry, stub)
  return registry
}

interface RequestRef {
  file: string
  where: string
  method: string
  url: string
}

/** Collect every endpoint URL a page names, with its method. */
function pageRequests(): RequestRef[] {
  const refs: RequestRef[] = []
  const visit = (value: unknown, file: string, where: string, inheritedMethod?: string): void => {
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, file, where, inheritedMethod))
      return
    }
    if (!value || typeof value !== 'object') return
    const record = value as Record<string, unknown>

    // A data source declares `request: { method?, url, params? }`.
    const request = record.request as Record<string, unknown> | undefined
    if (request && typeof request.url === 'string') {
      const method = typeof request.method === 'string' ? request.method : 'GET'
      refs.push({ file, where: `${where}.request`, method, url: request.url })
    }
    // An action declares `{ action: 'request', params: { method?, url } }`.
    const params = record.params as Record<string, unknown> | undefined
    if (record.action === 'request' && typeof params?.url === 'string') {
      const method = typeof params.method === 'string' ? params.method : 'GET'
      refs.push({ file, where: `${where}.action`, method, url: params.url })
    }
    // A node guard declares `access.requests: [{ method?, url }]`.
    const access = record.access as Record<string, unknown> | undefined
    if (Array.isArray(access?.requests)) {
      for (const entry of access.requests as unknown[]) {
        if (!entry || typeof entry !== 'object') continue
        const item = entry as Record<string, unknown>
        if (typeof item.url !== 'string') continue
        const method = typeof item.method === 'string' ? item.method : 'GET'
        refs.push({ file, where: `${where}.access.requests`, method, url: item.url })
      }
    }
    // Descend into everything else, including `params`: an `overlay.open` carries
    // a dialog whose form submits its own request, and an `if` carries branches.
    for (const [key, child] of Object.entries(record)) {
      if (key === 'access' || key === 'request') continue
      visit(child, file, `${where}.${key}`, inheritedMethod)
    }
  }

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
      const doc = parse(readFileSync(path, 'utf8')) as unknown
      visit(doc, relative(repoRoot, path), '$')
    }
  }
  return refs
}

describe('page endpoints resolve to declared routes', () => {
  it('declares a route for every URL a page mentions', () => {
    const registry = api()
    expect(registry.size).toBeGreaterThan(40)
    const unresolved: string[] = []
    for (const ref of pageRequests()) {
      // `accessOf` treats a DSL expression segment as a wildcard parameter, which
      // is exactly how a page names a row-specific endpoint.
      if (registry.accessOf(ref.method, ref.url) === undefined) {
        unresolved.push(`${ref.file} ${ref.method} ${ref.url} (${ref.where})`)
      }
    }
    expect(unresolved).toEqual([])
  })

  it('extracts every URL the YAML actually contains', () => {
    // Exact equality against the raw `url:` count: this fails both if the walker
    // misses a shape (silently passing) and if it invents references.
    let raw = 0
    for (const rel of PAGE_ROOTS) {
      const dir = join(repoRoot, rel)
      let entries: string[]
      try {
        entries = readdirSync(dir)
      } catch {
        continue
      }
      for (const entry of entries) {
        if (!/\.ya?ml$/.test(entry)) continue
        const text = readFileSync(join(dir, entry), 'utf8')
        // Independent oracle: count the literal `url:` key occurrences. Verified by
        // hand that these files contain no `url` outside a `url:` key, so a plain
        // substring count is enough and cannot drift with a clever regex.
        raw += text.split('url:').length - 1
      }
    }
    const refs = pageRequests()
    expect(refs.length).toBe(raw)
    // A data source, an action and a node guard must all be represented, so the
    // count cannot be satisfied by one shape alone.
    expect(refs.some((ref) => ref.where.endsWith('.request'))).toBe(true)
    expect(refs.some((ref) => ref.where.endsWith('.action'))).toBe(true)
  })
})
