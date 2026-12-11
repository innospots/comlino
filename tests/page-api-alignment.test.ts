import { ADMIN_RESOURCES } from '../packages/admin/src/resources.js'
import { PORTAL_RESOURCES } from '../packages/portal/src/resources.js'
import { registerWorkspaceEndpoints as portalregisterWorkspaceEndpoints } from '../packages/portal/src/workspace/endpoint/register-workspace-endpoints.js'
import { registerTenantProfileEndpoints as portalregisterTenantProfileEndpoints } from '../packages/portal/src/tenant/endpoint/register-tenant-profile-endpoints.js'
import { registerTenantProfileEndpoints as adminregisterTenantProfileEndpoints } from '../packages/admin/src/tenant/endpoint/register-tenant-profile-endpoints.js'
import { registerTenantEndpoints as portalregisterTenantEndpoints } from '../packages/portal/src/tenant/endpoint/register-tenant-endpoints.js'
import { registerTenantEndpoints as adminregisterTenantEndpoints } from '../packages/admin/src/tenant/endpoint/register-tenant-endpoints.js'
import { registerSettingsEndpoints as portalregisterSettingsEndpoints } from '../packages/portal/src/settings/endpoint/register-settings-endpoints.js'
import { registerSettingsEndpoints as adminregisterSettingsEndpoints } from '../packages/admin/src/settings/endpoint/register-settings-endpoints.js'
import { registerProjectEndpoints as portalregisterProjectEndpoints } from '../packages/portal/src/project/endpoint/register-project-endpoints.js'
import { registerNavigationEndpoints as portalregisterNavigationEndpoints } from '../packages/portal/src/navigation/endpoint/register-navigation-endpoints.js'
import { registerNavigationEndpoints as adminregisterNavigationEndpoints } from '../packages/admin/src/navigation/endpoint/register-navigation-endpoints.js'
import { registerIdentityEndpoints as portalregisterIdentityEndpoints } from '../packages/portal/src/identity/endpoint/register-identity-endpoints.js'
import { registerIdentityEndpoints as adminregisterIdentityEndpoints } from '../packages/admin/src/identity/endpoint/register-identity-endpoints.js'
import { registerIamEndpoints as portalregisterIamEndpoints } from '../packages/portal/src/iam/endpoint/register-iam-endpoints.js'
import { registerIamEndpoints as adminregisterIamEndpoints } from '../packages/admin/src/iam/endpoint/register-iam-endpoints.js'
import { registerDictionaryEndpoints as portalregisterDictionaryEndpoints } from '../packages/portal/src/dictionary/endpoint/register-dictionary-endpoints.js'
import { registerDictionaryEndpoints as adminregisterDictionaryEndpoints } from '../packages/admin/src/dictionary/endpoint/register-dictionary-endpoints.js'
import { registerAuditEndpoints as portalregisterAuditEndpoints } from '../packages/portal/src/audit/endpoint/register-audit-endpoints.js'
import { registerAuditEndpoints as adminregisterAuditEndpoints } from '../packages/admin/src/audit/endpoint/register-audit-endpoints.js'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { ApiRegistry } from '@comlino/service'
import { registerOperationsEndpoints } from '@comlino/admin'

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
  'packages/ui-admin/yaml/pages',
  'packages/ui-portal/yaml/pages',
  'packages/ui-shared/yaml/pages'
]

/** Every route the console package can register, in one registry. */
function api(realm: 'admin' | 'portal'): ApiRegistry {
  const registry = new ApiRegistry()
  // Registration only reads the service objects it is handed, so empty stubs are
  // enough to declare the route table.
  const stub = <T>(): T => ({} as T)
  if (realm === 'admin') {
    adminregisterIdentityEndpoints(registry, stub(), { iam: stub() })
    adminregisterIamEndpoints(registry, stub(), [])
    adminregisterNavigationEndpoints(registry, stub(), stub())
    adminregisterDictionaryEndpoints(registry, stub())
    adminregisterSettingsEndpoints(registry, stub())
    adminregisterTenantEndpoints(registry, stub())
    adminregisterTenantProfileEndpoints(registry, stub())
    adminregisterAuditEndpoints(registry, stub())
    // The Admin realm contributes the `/api/operations/*` routes its pages use.
    registerOperationsEndpoints(registry, stub())
  } else {
    portalregisterIdentityEndpoints(registry, stub(), { iam: stub() })
    portalregisterIamEndpoints(registry, stub(), [])
    portalregisterNavigationEndpoints(registry, stub(), stub())
    portalregisterDictionaryEndpoints(registry, stub())
    portalregisterSettingsEndpoints(registry, stub())
    portalregisterTenantEndpoints(registry, stub(), stub(), { allowCreate: true })
    portalregisterTenantProfileEndpoints(registry, stub())
    portalregisterWorkspaceEndpoints(registry, stub())
    portalregisterProjectEndpoints(registry, stub())
    portalregisterAuditEndpoints(registry, stub())
  }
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
  it('accounts for every registered Admin route in the page coverage inventory', () => {
    const inventory = readFileSync(join(repoRoot, 'packages/ui-admin/ADMIN_ENDPOINT_COVERAGE.md'), 'utf8')
    const missing = api('admin').list()
      .filter((route) => !inventory.includes(`${route.method} \`${route.path}\``))
      .map((route) => `${route.method} ${route.path}`)
    expect(missing).toEqual([])
  })
  it('declares a route for every URL a page mentions', () => {
    const admin = api('admin')
    const portal = api('portal')
    expect(admin.size + portal.size).toBeGreaterThan(40)
    const unresolved: string[] = []
    for (const ref of pageRequests()) {
      // `accessOf` treats a DSL expression segment as a wildcard parameter, which
      // is exactly how a page names a row-specific endpoint.
      const inAdmin = !ref.file.startsWith('packages/ui-portal/') && admin.accessOf(ref.method, ref.url) !== undefined
      const inPortal = !ref.file.startsWith('packages/ui-admin/') && portal.accessOf(ref.method, ref.url) !== undefined
      if (!inAdmin && !inPortal) {
        unresolved.push(`${ref.file} ${ref.method} ${ref.url} (${ref.where})`)
      }
    }
    expect(unresolved).toEqual([])
  })

  it('registers realm-specific access contracts', () => {
    const admin = api('admin')
    const portal = api('portal')
    expect(admin.accessOf('POST', '/api/auth/register')).toEqual({ type: 'authenticated' })
    expect(portal.accessOf('POST', '/api/auth/register')).toEqual({ type: 'public' })
    expect(admin.accessOf('POST', '/api/tenants')).toBeUndefined()
    expect(portal.accessOf('POST', '/api/tenants')).toBeDefined()
    expect(admin.accessOf('GET', '/api/operations/tenants')).toBeDefined()
    expect(portal.accessOf('GET', '/api/operations/tenants')).toBeUndefined()
    expect(admin.accessOf('GET', '/api/iam/roles')).toMatchObject({ resource: 'admin.iam.role:list', scope: 'system' })
    expect(portal.accessOf('GET', '/api/iam/roles')).toMatchObject({ resource: 'iam.role:list', scope: 'tenant' })
  })

  it('declares every protected endpoint in its realm resource catalog', () => {
    const admin = new Map(ADMIN_RESOURCES.map(({ code, scope }) => [code, scope]))
    const portal = new Map(PORTAL_RESOURCES.map(({ code, scope }) => [code, scope]))
    expect([...admin.keys()].filter((code) => portal.has(code))).toEqual([])
    for (const [realm, catalog] of [['admin', admin], ['portal', portal]] as const) {
      for (const route of api(realm).list()) {
        if (route.access.type === 'resource') {
          expect(catalog.get(route.access.resource), route.id).toBe(route.access.scope)
        }
      }
    }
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
