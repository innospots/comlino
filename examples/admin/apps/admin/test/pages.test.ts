import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parse } from 'yaml'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const yamlRoot = join(appRoot, 'src', 'server', 'yaml')
const uiAdminRoot = fileURLToPath(new URL('../../../../../packages/ui-admin', import.meta.url))
const uiSharedRoot = fileURLToPath(new URL('../../../../../packages/ui-shared', import.meta.url))
const demoRoot = fileURLToPath(new URL('../../../packages/demo', import.meta.url))

const anonymous = { id: 'anonymous', kind: 'anonymous' as const }
const operator = { id: 'u1', kind: 'user' as const, displayName: 'Operator' }

function context(principal: typeof anonymous | typeof operator) {
  return {
    applicationId: 'example-admin',
    realm: 'admin' as const,
    requestId: 'test',
    traceId: 'test',
    principal,
    scope: { type: 'system' as const },
    locale: 'zh-CN',
    timezone: 'UTC'
  }
}

async function deployedResources(): Promise<PactorResourceLoader> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  await loader.load(yamlRoot)
  await loader.registerModule({ id: 'comlino.ui-admin', root: uiAdminRoot })
  await loader.registerModule({ id: 'comlino.ui-shared', root: uiSharedRoot })
  await loader.registerModule({ id: 'example.admin.demo', root: demoRoot })
  return loader
}

interface MenuLike {
  pageId?: string
  children?: ReadonlyArray<MenuLike>
}

function collectMenuPageIds(entries: ReadonlyArray<MenuLike>): string[] {
  return entries.flatMap((entry) => [
    ...(entry.pageId !== undefined ? [entry.pageId] : []),
    ...collectMenuPageIds(entry.children ?? [])
  ])
}

describe('admin example pages', () => {
  it('loads shell, framework and installed demo pages with routes', async () => {
    const loader = await deployedResources()
    expect(loader.page('example-admin-home')).toBeDefined()
    expect(loader.page('comlino.admin.login')).toBeDefined()
    expect(loader.page('comlino.console.users')).toBeDefined()
    expect(loader.page('comlino.error.404')).toBeDefined()
    expect(loader.page('example.admin.demo:overview')).toBeDefined()
    expect(loader.page('example.admin.demo:projects')).toBeDefined()
    expect(loader.page('example.admin.demo:project-detail')).toBeDefined()
    expect(loader.page('example.admin.demo:tenants')).toBeDefined()
    expect(loader.sitemapEntries()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'example.admin.demo:overview', path: '/demo/overview' }),
        expect.objectContaining({ id: 'example.admin.demo:projects', path: '/demo/projects' }),
        expect.objectContaining({
          id: 'example.admin.demo:project-detail',
          path: '/demo/projects/:projectId'
        }),
        expect.objectContaining({ id: 'example.admin.demo:tenants', path: '/demo/tenants' })
      ])
    )
  })

  it('merges module menus and keeps the login route anonymous-safe', async () => {
    const loader = await deployedResources()
    const host = new WebHostService({ applicationId: 'example-admin', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    expect(sitemap.menus.map((menu) => menu.id)).toEqual(
      expect.arrayContaining(['home', 'demo', 'login'])
    )
    const demoGroup = sitemap.menus.find((menu) => menu.id === 'demo')
    // Anonymous callers keep the public overview but lose the resource-gated
    // tenants entry; the page itself still re-authorizes on direct access.
    expect(demoGroup?.children?.map((menu) => menu.pageId)).toEqual([
      'example.admin.demo:overview'
    ])
    await expect(host.page('comlino.admin.login', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example.admin.demo:overview', context(anonymous))).resolves.toBeTruthy()
  })

  it('exposes every ui-admin page in a menu', async () => {
    const loader = await deployedResources()
    const sitemap = parse(readFileSync(join(uiAdminRoot, 'yaml', 'sitemap.yaml'), 'utf8')) as {
      pages: Array<{ id: string }>
    }
    const referenced = new Set(collectMenuPageIds(loader.menuEntries()))
    expect(sitemap.pages.map((page) => page.id).filter((id) => !referenced.has(id))).toEqual([])
  })

  it('renders the public landing page with its own layout and login entry', async () => {
    const loader = await deployedResources()
    const homeMenu = loader.menuEntries().find((menu) => menu.id === 'home')
    expect(homeMenu).toMatchObject({ layout: 'public', pageId: 'example-admin-home' })

    const host = new WebHostService({ applicationId: 'example-admin', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    expect(sitemap.menus.find((menu) => menu.id === 'home')).toMatchObject({ public: true })
    await expect(host.page('example-admin-home', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example.admin.demo:tenants', context(anonymous))).rejects.toThrow()
  })

  it('authorizes the resource-gated demo page independently of its menu', async () => {
    const loader = await deployedResources()
    const host = new WebHostService({
      applicationId: 'example-admin',
      loader,
      permissions: {
        effectiveResourceCodes: async () => new Set(['operations.tenant:list'])
      }
    })
    await expect(host.page('example.admin.demo:tenants', context(anonymous))).rejects.toThrow()
    await expect(host.page('example.admin.demo:tenants', context(operator))).resolves.toBeTruthy()
  })

  it('authorizes demo projects with the extension resource codes', async () => {
    const loader = await deployedResources()
    const host = new WebHostService({
      applicationId: 'example-admin',
      loader,
      permissions: {
        effectiveResourceCodes: async () => new Set(['example.admin.demo.project:list'])
      }
    })
    await expect(host.page('example.admin.demo:projects', context(anonymous))).rejects.toThrow()
    await expect(host.page('example.admin.demo:projects', context(operator))).resolves.toBeTruthy()
    // Detail requires its own read resource; holding list is not enough.
    await expect(host.page('example.admin.demo:project-detail', context(operator))).rejects.toThrow()

    const withRead = new WebHostService({
      applicationId: 'example-admin',
      loader,
      permissions: {
        effectiveResourceCodes: async () =>
          new Set(['example.admin.demo.project:list', 'example.admin.demo.project:read'])
      }
    })
    await expect(withRead.page('example.admin.demo:project-detail', context(operator))).resolves.toBeTruthy()
    const sitemap = await withRead.mergedSitemap(context(operator))
    const demoGroup = sitemap.menus.find((menu) => menu.id === 'demo')
    expect(demoGroup?.children?.map((menu) => menu.pageId)).toEqual([
      'example.admin.demo:overview',
      'example.admin.demo:projects'
    ])
  })
})
