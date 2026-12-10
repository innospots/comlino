import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { beforeAll, describe, expect, it } from 'vitest'
import { ContributionRegistry, type ContributionSnapshot } from '@comlino/core/runtime'
import { adminContributionSource } from '@comlino/admin'

const root = fileURLToPath(new URL('..', import.meta.url))

/**
 * Admin-only resources declared by `packages/profile-admin`. Mirrored here so the
 * test asserts against the catalog the application actually freezes rather than a
 * separately maintained copy.
 */
const ADMIN_RESOURCES = [
  { code: 'example.profile.admin.preference:list', labelKey: 'example.profile.admin.preference.list', scope: 'system' as const, targets: ['admin' as const] },
  { code: 'example.profile.admin.preference:read', labelKey: 'example.profile.admin.preference.read', scope: 'system' as const, targets: ['admin' as const] }
]

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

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
  return result
}

interface PageAccess {
  type?: string
  resource?: string
}

/** Read a page's access block from an absolute path. */
function pageAccessOf(file: string): PageAccess | undefined {
  return (parse(readFileSync(file, 'utf8')) as { access?: PageAccess }).access
}

/** Frozen Admin-realm catalog, built once from the real contribution sources. */
let snapshot: ContributionSnapshot
let catalog: Set<string>

beforeAll(async () => {
  const registry = new ContributionRegistry('admin')
  await registry.collect(adminContributionSource({ workspace: false, project: false }))
  await registry.collect({
    extensionId: 'example.profile.admin',
    componentId: 'profile-admin',
    version: '0.1.0',
    targets: ['admin'],
    contribute(registrar) {
      registrar.resources(ADMIN_RESOURCES)
    }
  })
  snapshot = registry.freeze()
  catalog = new Set(snapshot.resources.map((resource) => resource.code))
})

describe('admin bootstrap resources', () => {
  it('grants only resources that the catalog actually declares', () => {
    const roles = readYaml<{ roles: Array<{ roleCode: string; administrator?: boolean; resources?: string[] }> }>(
      'apps/admin/config/bootstrap/roles.yaml'
    ).roles
    const unknown: string[] = []
    for (const role of roles) {
      for (const code of role.resources ?? []) {
        if (!catalog.has(code)) unknown.push(`${role.roleCode}: ${code}`)
      }
    }
    // A typo here is silently skipped at startup, leaving a role with fewer
    // rights than the file suggests, so the file is checked like code.
    expect(unknown).toEqual([])
  })

  it('has at least one administrator role that needs no explicit list', () => {
    const roles = readYaml<{ roles: Array<{ roleCode: string; administrator?: boolean }> }>(
      'apps/admin/config/bootstrap/roles.yaml'
    ).roles
    const administrators = roles.filter((role) => role.administrator === true)
    expect(administrators.length).toBeGreaterThan(0)
    // An administrator receives the whole catalog, so it must not also declare
    // a partial list that would be ignored.
    for (const role of administrators) {
      const file = readYaml<{ roles: Array<{ roleCode: string; resources?: string[] }> }>(
        'apps/admin/config/bootstrap/roles.yaml'
      ).roles.find((entry) => entry.roleCode === role.roleCode)
      expect(file?.resources ?? []).toEqual([])
    }
  })

  it('binds every bootstrap user to a declared role', () => {
    const roles = new Set(
      readYaml<{ roles: Array<{ roleCode: string }> }>('apps/admin/config/bootstrap/roles.yaml').roles.map(
        (role) => role.roleCode
      )
    )
    const users = readYaml<{ users: Array<{ loginName: string; roleCodes?: string[] }> }>(
      'apps/admin/config/bootstrap/users.yaml'
    ).users
    const unknown: string[] = []
    for (const user of users) {
      expect(user.roleCodes?.length ?? 0, `${user.loginName} has no role`).toBeGreaterThan(0)
      for (const code of user.roleCodes ?? []) {
        if (!roles.has(code)) unknown.push(`${user.loginName}: ${code}`)
      }
    }
    expect(unknown).toEqual([])
  })
})

describe('admin page and menu resources', () => {

  it('declares only catalog resources on every admin page', () => {
    const pages = [
      ...yamlFiles(join(root, 'apps/admin/src/server/yaml/pages')),
      ...yamlFiles(join(root, '../../packages/ui-admin/yaml/pages')),
      ...yamlFiles(join(root, '../../packages/ui-console/yaml/pages'))
    ]
    const unknown: string[] = []
    for (const file of pages) {
      const access = pageAccessOf(file)
      if (access?.type !== 'resource' || access.resource === undefined) continue
      const sharedUi = file.startsWith(join(root, '../../packages/ui-console/yaml/pages') + '/')
      const declared = catalog.has(access.resource) || (sharedUi && catalog.has(`admin.${access.resource}`))
      if (!declared) unknown.push(`${file.replace(root, '')}: ${access.resource}`)
    }
    expect(unknown).toEqual([])
  })

  it('declares only catalog resources on admin menu entries', () => {
    const sitemap = readYaml<{
      menus: Array<{ id: string; resource?: string; children?: Array<{ id: string; resource?: string }> }>
    }>('apps/admin/src/server/yaml/sitemap.yaml')
    const entries = sitemap.menus.flatMap((menu) => [menu, ...(menu.children ?? [])])
    const unknown: string[] = []
    for (const entry of entries) {
      if (entry.resource === undefined) continue
      if (!catalog.has(entry.resource)) unknown.push(`${entry.id}: ${entry.resource}`)
    }
    expect(unknown).toEqual([])
  })

  it('gives every menu page a route the loader accepts', () => {
    // Menus are the only navigation source; a menu pointing at an unknown page
    // renders a dead entry the client cannot resolve.
    const declared = new Set<string>()
    for (const file of yamlFiles(join(root, 'apps/admin/src/server/yaml/pages'))) {
      declared.add((parse(readFileSync(file, 'utf8')) as { page: { id: string } }).page.id)
    }
    const moduleSitemaps = ['../../packages/ui-admin/yaml/sitemap.yaml', '../../packages/ui-console/yaml/sitemap.yaml']
    for (const path of moduleSitemaps) {
      for (const page of readYaml<{ pages: Array<{ id: string }> }>(path).pages) declared.add(page.id)
    }
    const sitemap = readYaml<{
      menus: Array<{ id: string; pageId?: string; children?: Array<{ id: string; pageId?: string }> }>
    }>('apps/admin/src/server/yaml/sitemap.yaml')
    const entries = sitemap.menus.flatMap((menu) => [menu, ...(menu.children ?? [])])
    const missing = entries
      .filter((entry) => entry.pageId !== undefined)
      // Namespaced ids belong to installed modules; only shell/framework pages
      // are resolvable here.
      .filter((entry) => !entry.pageId!.includes(':'))
      .filter((entry) => !declared.has(entry.pageId!))
      .map((entry) => `${entry.id}: ${entry.pageId}`)
    expect(missing).toEqual([])
  })
})
