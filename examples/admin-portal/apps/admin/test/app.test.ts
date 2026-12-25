import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const yamlRoot = join(appRoot, 'src', 'server', 'yaml')
/** Framework packages the running app loads through `web.modules`. */
const uiAdminRoot = fileURLToPath(new URL('../../../../../packages/ui-admin', import.meta.url))
const uiSharedRoot = fileURLToPath(new URL('../../../../../packages/ui-shared', import.meta.url))

function context(principal: { id: string; kind: string; displayName?: string }) {
  return {
    applicationId: 'example.admin-portal',
    realm: 'admin' as const,
    requestId: 'test',
    traceId: 'test',
    principal,
    scope: { type: 'system' as const },
    locale: 'zh-CN',
    timezone: 'UTC'
  }
}

const anonymous = { id: 'anonymous', kind: 'anonymous' }

async function appResources(): Promise<PactorResourceLoader> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  await loader.load(yamlRoot)
  return loader
}

/** App resources plus the framework packages `web.modules` declares. */
async function deployedResources(): Promise<PactorResourceLoader> {
  const loader = await appResources()
  await loader.registerModule({ id: '@comlino/ui-admin', root: uiAdminRoot })
  await loader.registerModule({ id: '@comlino/ui-shared', root: uiSharedRoot })
  return loader
}

describe('admin shell sitemap', () => {
  it('declares only shell pages itself', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    // The login page belongs to @comlino/ui-admin; the app must not redeclare it
    // or the loader rejects the duplicate path at startup.
    expect((await host.mergedSitemap(context(anonymous))).pages.map((page) => page.id)).toEqual([
      'example-admin-home',
      'example-admin-login',
      'example-admin-forgot-password',
      'example-admin-reset-password'
    ])
  })

  it('routes the package login page to /login for anonymous visitors', async () => {
    const loader = await deployedResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    // The package page keeps its own /admin/login path; the app menu is what
    // routes it to /login, which is where `web.loginPath` sends anonymous users.
    expect(sitemap.pages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'example-admin-home', path: '/' }),
        expect.objectContaining({ id: 'comlino.admin.login', path: '/admin/login' }),
        expect.objectContaining({ id: 'comlino.error.404', path: '/404' }),
        expect.objectContaining({ id: 'comlino.error.forbidden', path: '/403' }),
        expect.objectContaining({ id: 'comlino.error.internal', path: '/500' })
      ])
    )
    expect(sitemap.menus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'login', pageId: 'example-admin-login', path: '/login' }),
        expect.objectContaining({
          id: 'forgot-password',
          pageId: 'example-admin-forgot-password',
          path: '/forgot-password'
        }),
        expect.objectContaining({
          id: 'reset-password',
          pageId: 'example-admin-reset-password',
          path: '/admin/reset-password'
        }),
        expect.objectContaining({
          id: 'change-password',
          pageId: 'comlino.admin.change-password',
          path: '/change-password'
        })
      ])
    )
    expect(sitemap.menus.map((menu) => menu.id)).toEqual([
      'home',
      'login',
      'forgot-password',
      'reset-password',
      'change-password',
      'error-404',
      'error-forbidden',
      'error-internal'
    ])
    // Anonymous redirects land on /login, so the target must be fetchable
    // without a session; page authorization is independent of the sitemap.
    await expect(host.page('example-admin-login', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example-admin-forgot-password', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example-admin-reset-password', context(anonymous))).resolves.toBeTruthy()
  })

  it('keeps the module page out of the admin shell until the module is installed', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context({ id: 'admin', kind: 'user' }))
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('profile')
  })

  it('exposes admin user management with create and reset actions for authorized operators', async () => {
    const loader = await deployedResources()
    const page = loader.page('comlino.console.users')
    expect(page?.access).toEqual({ type: 'resource', resource: 'iam.user:list' })
    const source = readFileSync(
      join(uiAdminRoot, 'yaml', 'pages', 'console-users.page.yaml'),
      'utf8'
    )
    expect(source).toContain('新建用户')
    expect(source).toContain('MultiSelect')
    expect(source).toContain('重置密码')
    expect(source).toContain('/api/iam/users/${state.resetUserId}/reset-password')
    expect(source).toContain('手动设置密码')
    expect(source).toContain('temporaryPassword')
    expect(source).toContain('passwordChangeRequired')
    const host = new WebHostService({
      applicationId: 'example.admin-portal',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.user:list']) }
    })
    const sitemap = await host.mergedSitemap(context({ id: 'admin', kind: 'user' }))
    expect(sitemap.menus).toContainEqual(
      expect.objectContaining({
        id: 'console',
        children: expect.arrayContaining([
          expect.objectContaining({
            id: 'console-users',
            pageId: 'comlino.console.users',
            title: '用户管理'
          })
        ])
      })
    )
    await expect(host.page('comlino.console.users', context({ id: 'admin', kind: 'user' }))).resolves.toBeTruthy()
  })
})

describe('admin sitemap source of truth', () => {
  it('references the profile admin page by its namespaced id', () => {
    const sitemap = parse(readFileSync(join(yamlRoot, 'sitemap.yaml'), 'utf8')) as {
      pages: Array<{ id: string }>
      menus: Array<{ pageId?: string; children?: Array<{ pageId?: string }> }>
    }
    const pageIds = new Set(sitemap.pages.map((page) => page.id))
    const referenced = sitemap.menus.flatMap((menu) => [
      ...(menu.pageId !== undefined ? [menu.pageId] : []),
      ...(menu.children ?? []).flatMap((child) => (child.pageId !== undefined ? [child.pageId] : []))
    ])
    // Unnamespaced ids are either app shell pages or framework console/admin pages
    // contributed by @comlino/ui-admin and @comlino/ui-shared.
    expect(
      referenced
        .filter((pageId) => !pageId.includes(':'))
        .every((pageId) => pageIds.has(pageId) || pageId.startsWith('comlino.'))
    ).toBe(true)
    expect(referenced).toContain('example.profile.admin:preferences')
  })
})
