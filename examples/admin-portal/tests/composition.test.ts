import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

interface Sitemap {
  pages?: Array<{ id: string }>
  menus: Array<{
    id: string
    pageId?: string
    children?: Array<{ pageId?: string }>
  }>
}

function menuPageIds(sitemap: Sitemap): string[] {
  return sitemap.menus.flatMap((menu) => [
    ...(menu.pageId !== undefined ? [menu.pageId] : []),
    ...(menu.children ?? []).flatMap((child) => (child.pageId !== undefined ? [child.pageId] : []))
  ])
}

describe('admin-portal composition', () => {
  it('keeps example packages out of app web.modules', () => {
    for (const realm of ['portal', 'admin']) {
      const config = readYaml<{ web: { modules: string[] } }>(`apps/${realm}/config/application.dev.yaml`)
      for (const name of ['@example/profile-core', '@example/profile-portal', '@example/profile-admin', '@example/workbench']) {
        expect(config.web.modules).not.toContain(name)
      }
    }
  })

  it('resolves every namespaced menu page to a package page', () => {
    const known = new Set([
      ...readYaml<{ pages: Array<{ id: string }> }>('packages/profile-portal/src/pages/sitemap.yaml').pages.map(
        (page) => `example.profile.portal:${page.id}`
      ),
      ...readYaml<{ pages: Array<{ id: string }> }>('packages/profile-admin/src/pages/sitemap.yaml').pages.map(
        (page) => `example.profile.admin:${page.id}`
      ),
      ...readYaml<{ pages: Array<{ id: string }> }>('packages/workbench/src/pages/sitemap.yaml').pages.map(
        (page) => `example.workbench:${page.id}`
      )
    ])
    for (const realm of ['portal', 'admin']) {
      const sitemap = readYaml<Sitemap>(`apps/${realm}/src/server/yaml/sitemap.yaml`)
      for (const pageId of menuPageIds(sitemap)) {
        if (!pageId.includes(':')) continue
        expect(known.has(pageId), `${realm} menu references unknown ${pageId}`).toBe(true)
      }
    }
  })

  it('keeps package, extension and Pactor module identities aligned', () => {
    for (const name of ['profile-core', 'profile-portal', 'profile-admin', 'workbench']) {
      const dir = join(root, 'packages', name)
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
        name: string
        version: string
      }
      const extension = readYaml<{
        id: string
        version: string
        frontend?: { modules: Array<{ id: string; package: string }> }
      }>(`packages/${name}/extension.yaml`)
      expect(extension.version).toBe(pkg.version)
      if (extension.frontend) {
        const pactor = readYaml<{ id: string }>(`packages/${name}/pactor.module.json`)
        expect(pactor.id).toBe(extension.id)
        expect(extension.frontend.modules[0]?.id).toBe(extension.id)
        expect(extension.frontend.modules[0]?.package).toBe(pkg.name)
      }
      expect(existsSync(join(dir, 'README.md'))).toBe(true)
    }
  })

  it('keeps resource catalog declarations aligned with package resources', () => {
    for (const name of ['profile-portal', 'profile-admin']) {
      const extension = readYaml<{ id: string }>(`packages/${name}/extension.yaml`)
      const declaration = readYaml<{
        apiVersion: string
        kind: string
        metadata: { catalogId: string }
        domains: Array<{ modules: Array<{ resources: Array<{ code: string }> }> }>
      }>(`packages/${name}/resource-catalog.yaml`)
      expect(declaration.apiVersion).toBe('comlino.resources/v1')
      expect(declaration.kind).toBe('ResourceCatalog')
      expect(declaration.metadata.catalogId).toBe(extension.id)
      const codes = declaration.domains.flatMap((domain) =>
        domain.modules.flatMap((module) => module.resources.map((resource) => resource.code))
      )
      expect(codes.length).toBeGreaterThan(0)
      expect(new Set(codes).size).toBe(codes.length)
    }
  })

  it('enables portal and admin packages in their own desired state', () => {
    const portal = readYaml<{ extensions: Record<string, unknown> }>('config/extensions.portal.yaml')
    const admin = readYaml<{ extensions: Record<string, unknown> }>('config/extensions.admin.yaml')
    expect(Object.keys(portal.extensions).sort()).toEqual([
      'example.profile.core',
      'example.profile.portal',
      'example.workbench'
    ])
    expect(Object.keys(admin.extensions).sort()).toEqual([
      'example.profile.admin',
      'example.profile.core'
    ])
  })

  it('keeps core i18n catalogs complete for every declared resource', () => {
    const read = (path: string): Record<string, string> =>
      JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, string>
    const zh = read('packages/profile-core/resources/i18n/zh-CN.json')
    const en = read('packages/profile-core/resources/i18n/en-US.json')
    expect(Object.keys(zh).sort()).toEqual(Object.keys(en).sort())
    for (const key of [
      'example.profile.preference.read',
      'example.profile.preference.update',
      'example.profile.contact.read',
      'example.profile.contact.update',
      'example.profile.admin.preference.list',
      'example.profile.admin.preference.read'
    ]) {
      expect(zh[key], `zh ${key}`).toBeTruthy()
      expect(en[key], `en ${key}`).toBeTruthy()
    }
  })

  it('ships the optional bootstrap role/user files', () => {
    const adminRoles = readYaml<{ roles: Array<{ roleCode: string }> }>('apps/admin/config/bootstrap/roles.yaml')
    const adminUsers = readYaml<{ users: Array<{ loginName: string }> }>('apps/admin/config/bootstrap/users.yaml')
    const portalRoles = readYaml<{ roles: Array<{ roleCode: string }> }>('apps/portal/config/bootstrap/roles.yaml')
    const portalUsers = readYaml<{ users: Array<{ loginName: string }> }>('apps/portal/config/bootstrap/users.yaml')
    expect(adminRoles.roles.map((role) => role.roleCode)).toEqual(expect.arrayContaining(['sys_admin', 'operator']))
    expect(adminUsers.users.map((user) => user.loginName)).toEqual(expect.arrayContaining(['admin', 'opt01']))
    expect(portalRoles.roles.map((role) => role.roleCode)).toContain('portal_user')
    expect(portalUsers.users.map((user) => user.loginName)).toEqual(expect.arrayContaining(['alice', 'bob']))
  })

  it('has a source page for every module sitemap entry', () => {
    const pageFiles = (directory: string): string[] => {
      const result: string[] = []
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name)
        if (entry.isDirectory()) result.push(...pageFiles(path))
        else if (entry.name.endsWith('.page.yaml')) result.push(path)
      }
      return result
    }
    for (const name of ['profile-portal', 'profile-admin', 'workbench']) {
      const sitemap = readYaml<{ pages: Array<{ id: string }> }>(`packages/${name}/src/pages/sitemap.yaml`)
      const files = pageFiles(join(root, 'packages', name, 'src', 'pages'))
      for (const page of sitemap.pages) {
        expect(files.some((file) => file.endsWith(`${page.id}.page.yaml`)), `${name}:${page.id}`).toBe(true)
      }
    }
  })
})
