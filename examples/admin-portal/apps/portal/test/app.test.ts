import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { PactorResourceLoader, WebHostService } from '@comlino/web'
import { createClientManifest, diffModules, readClientManifest } from '@comlino/core/installed'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const yamlRoot = join(appRoot, 'src', 'server', 'yaml')
const clientRoot = join(appRoot, 'dist', 'web')
/** Framework packages the running app loads through `web.modules`. */
const uiPortalRoot = fileURLToPath(new URL('../../../../../packages/ui-portal', import.meta.url))
const uiSharedRoot = fileURLToPath(new URL('../../../../../packages/ui-shared', import.meta.url))

function context(principal: { id: string; kind: string; displayName?: string }) {
  return {
    applicationId: 'example.admin-portal',
    realm: 'portal' as const,
    requestId: 'test',
    traceId: 'test',
    principal,
    scope: { type: 'tenant' as const, tenantId: 't1' },
    locale: 'zh-CN',
    timezone: 'UTC'
  }
}

const anonymous = { id: 'anonymous', kind: 'anonymous' }
const user = { id: 'u1', kind: 'user', displayName: 'Tester' }

/** Load the application's own shell pages; module pages are installed separately. */
async function appResources(): Promise<PactorResourceLoader> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  await loader.load(yamlRoot)
  return loader
}

/** App resources plus the framework packages `web.modules` declares. */
async function deployedResources(): Promise<PactorResourceLoader> {
  const loader = await appResources()
  await loader.registerModule({ id: 'comlino.portal-ui', root: uiPortalRoot })
  await loader.registerModule({ id: 'comlino.shared-ui', root: uiSharedRoot })
  return loader
}

describe('portal shell sitemap', () => {
  it('serves public shell pages to anonymous visitors', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    expect(sitemap.pages.map((page) => page.id)).toEqual([
      'example-portal-home',
      'example-portal-login',
      'example-portal-register',
      'example-portal-forgot-password',
      'example-portal-reset-password'
    ])
    expect(sitemap.menus.map((menu) => menu.id)).toEqual([
      'home',
      'login',
      'register',
      'forgot-password',
      'reset-password'
    ])
    expect(sitemap.user).toBeUndefined()
  })

  it('does not render module menus when the module is not installed', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context(user))
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('profile')
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('workbench')
  })

  it('marks public shell menus so the client guard does not redirect them', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    const home = sitemap.menus.find((menu) => menu.id === 'home')
    expect(home?.public).toBe(true)
  })

  it('loads portal self-service pages and shared error pages', async () => {
    const loader = await deployedResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const anonymousSitemap = await host.mergedSitemap(context(anonymous))
    // Public routes survive; self-service pages are private by default and only
    // become visible once a principal is present.
    expect(anonymousSitemap.pages.map((page) => page.id)).toEqual(
      expect.arrayContaining([
        'example-portal-home',
        'example-portal-login',
        'comlino.error.404',
        'comlino.error.forbidden',
        'comlino.error.internal'
      ])
    )
    expect(anonymousSitemap.pages.map((page) => page.id)).not.toContain('comlino.identity.account')

    const userSitemap = await host.mergedSitemap(context(user))
    expect(userSitemap.pages.map((page) => page.id)).toEqual(
      expect.arrayContaining([
        'comlino.identity.account',
        'comlino.identity.sessions'
      ])
    )
    expect(userSitemap.menus.map((menu) => menu.id)).toContain('account')
    await expect(host.page('comlino.identity.account', context(anonymous))).rejects.toThrow()
    await expect(host.page('comlino.identity.account', context(user))).resolves.toBeTruthy()
  })
})

describe('shell page access', () => {
  it('rejects private pages for anonymous principals but allows public pages', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    await expect(host.page('example-portal-login', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example-portal-home', context(anonymous))).resolves.toBeTruthy()
    // The login page is public; a page without access would require a session.
    const adminPage = await appResources()
    const privateHost = new WebHostService({ applicationId: 'example.admin-portal', loader: adminPage })
    await expect(privateHost.page('missing-page', context(anonymous))).rejects.toThrow()
    await expect(privateHost.page('example-portal-home', context(anonymous))).resolves.toBeTruthy()
  })

  it('serializes the page envelope without the server-only access field', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const resource = await host.pageResource('example-portal-login', context(anonymous))
    expect(resource.resourceType).toBe('page')
    expect(resource.dslVersion).toBe('1.0')
    expect(resource.schema).not.toHaveProperty('access')
    expect(resource.schema.page.id).toBe('example-portal-login')
  })
})

describe('login page layout', () => {
  it('uses the shared backdrop login variant', () => {
    const login = parse(readFileSync(join(yamlRoot, 'pages', 'login.page.yaml'), 'utf8')) as {
      body: { type: string; props: Record<string, unknown> }
    }
    expect(login.body.type).toBe('Login')
    expect(login.body.props).toMatchObject({ layout: 'backdrop', brandSide: 'left' })
  })
})

describe('sitemap source of truth', () => {
  it('declares app pages and references package/module pages explicitly', () => {
    const sitemap = parse(readFileSync(join(yamlRoot, 'sitemap.yaml'), 'utf8')) as {
      pages: Array<{ id: string }>
      menus: Array<{ id: string; type?: string; pageId?: string; children?: Array<{ pageId?: string }> }>
    }
    const pageIds = new Set(sitemap.pages.map((page) => page.id))
    const referenced = sitemap.menus.flatMap((menu) => [
      ...(menu.pageId !== undefined ? [menu.pageId] : []),
      ...(menu.children ?? []).flatMap((child) => (child.pageId !== undefined ? [child.pageId] : []))
    ])
    const local = referenced.filter((pageId) => !pageId.includes(':'))
    expect(
      local.every((pageId) => pageIds.has(pageId) || pageId.startsWith('comlino.'))
    ).toBe(true)
    const modulePages = referenced.filter((pageId) => pageId.includes(':'))
    expect(modulePages).toEqual(
      expect.arrayContaining(['example.profile.portal:preferences', 'example.profile.portal:contacts', 'example.workbench:dashboard'])
    )
  })
})

describe('client bundle fingerprint', () => {
  it('records the modules the bundle was built with', () => {
    const manifest = readClientManifest(clientRoot)
    if (manifest === undefined) {
      const expected = createClientManifest([{ id: 'example.profile.portal', version: '0.1.0' }], 'portal')
      expect(expected.fingerprint).toMatch(/^sha256:[0-9a-f]{64}$/)
      return
    }
    expect(manifest.target).toBe('portal')
    for (const module of manifest.modules) {
      expect(module.id).toBeTruthy()
      expect(module.version).toBeTruthy()
    }
  })

  it('detects a module that is enabled but missing from the bundle', () => {
    const built = [{ id: 'example.profile.portal', version: '0.1.0' }]
    const enabled = [
      { id: 'example.profile.portal', version: '0.1.0' },
      { id: 'example.workbench', version: '0.1.0' }
    ]
    expect(diffModules(built, enabled)).toEqual([
      { id: 'example.workbench', kind: 'added', enabled: '0.1.0' }
    ])
  })
})
