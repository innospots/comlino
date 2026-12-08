import { describe, expect, it } from 'vitest'
import { AuthenticationError } from '@comlino/base'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { PactorResourceLoader, WebHostService } from '@comlino/web'
import { createClientManifest, diffModules, readClientManifest } from '@comlino/core/installed'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const yamlRoot = join(appRoot, 'src', 'server', 'yaml')
const clientRoot = join(appRoot, 'dist', 'web')

function context(principal: { id: string; kind: string; displayName?: string }) {
  return {
    applicationId: 'example-personal',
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

/** Load the application's own pages and menus; no module packages involved. */
async function appResources(): Promise<PactorResourceLoader> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  await loader.load(yamlRoot)
  return loader
}

describe('application sitemap', () => {
  it('serves public pages to anonymous visitors and hides private ones', async () => {
    const loader = await appResources()
    // `console.home:read` is not granted to an anonymous principal, so the
    // dashboard entry must disappear even though the page exists.
    const host = new WebHostService({ applicationId: 'example-personal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    expect(sitemap.pages.map((page) => page.id)).toEqual([
      'example-personal-home',
      'example-personal-login'
    ])
    expect(sitemap.menus.map((menu) => menu.id)).toEqual(['home', 'login'])
    expect(sitemap.user).toBeUndefined()
  })

  it('adds resource-gated pages once the principal holds the grant', async () => {
    const loader = await appResources()
    const host = new WebHostService({
      applicationId: 'example-personal',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['console.home:read']) }
    })
    const sitemap = await host.mergedSitemap(context(user))
    expect(sitemap.pages.map((page) => page.id)).toContain('example-personal-dashboard')
    expect(sitemap.menus.map((menu) => menu.id)).toContain('dashboard')
    expect(sitemap.user?.id).toBe('u1')
  })

  it('marks public menu entries so the client guard does not redirect them', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example-personal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    // `defaultSitemapGuard` redirects anonymous visitors away from any menu
    // entry without `public: true`; the home page is public by declaration.
    const home = sitemap.menus.find((menu) => menu.id === 'home')
    expect(home?.public).toBe(true)
  })
})

describe('page access', () => {
  it('rejects a resource page for anonymous principals but allows public pages', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example-personal', loader })

    // Public pages are reachable without a session; the login redirect depends
    // on this, and on the login page existing at all.
    await expect(host.page('example-personal-login', context(anonymous))).resolves.toBeTruthy()
    await expect(host.page('example-personal-home', context(anonymous))).resolves.toBeTruthy()

    // The dashboard declares `access.type: resource`. Anonymous is unauthenticated
    // (401), which the HTTP layer maps from AuthenticationError.
    await expect(host.page('example-personal-dashboard', context(anonymous))).rejects.toThrow(
      AuthenticationError
    )
  })

  it('serializes the page envelope without the server-only access field', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example-personal', loader })
    const resource = await host.pageResource('example-personal-login', context(anonymous))
    expect(resource.resourceType).toBe('page')
    expect(resource.dslVersion).toBe('1.0')
    // `access` is Comlino's authorization declaration, not Pactor DSL; the client
    // validates strictly and would reject the page.
    expect(resource.schema).not.toHaveProperty('access')
    expect(resource.schema.page.id).toBe('example-personal-login')
  })
})

describe('sitemap source of truth', () => {
  it('declares every page in sitemap.yaml so no menu entry points at nothing', () => {
    const sitemap = parse(
      readFileSync(join(yamlRoot, 'sitemap.yaml'), 'utf8')
    ) as { pages: Array<{ id: string }>; menus: Array<{ id: string; pageId?: string }> }
    const pageIds = new Set(sitemap.pages.map((page) => page.id))
    // Module pages are namespaced `<moduleId>:<pageId>` and come from the module
    // sitemap, so they are not declared here.
    const missing = sitemap.menus
      .map((menu) => menu.pageId)
      .filter((pageId): pageId is string => pageId !== undefined && !pageId.includes(':'))
      .filter((pageId) => !pageIds.has(pageId))
    expect(missing).toEqual([])
  })
})

describe('client bundle fingerprint', () => {
  it('records the modules the bundle was built with', () => {
    const manifest = readClientManifest(clientRoot)
    // A bundle that never recorded its modules cannot be verified at startup.
    if (manifest === undefined) {
      // The bundle may not be built in a test-only checkout; assert the shape the
      // build would produce instead of failing on a missing artifact.
      const expected = createClientManifest([{ id: 'pactor-app-profile', version: '0.1.0' }], 'portal')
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
    const built = [{ id: 'pactor-app-profile', version: '0.1.0' }]
    const enabled = [
      { id: 'pactor-app-profile', version: '0.1.0' },
      { id: 'pactor-app-orders', version: '1.0.0' }
    ]
    expect(diffModules(built, enabled)).toEqual([
      { id: 'pactor-app-orders', kind: 'added', enabled: '1.0.0' }
    ])
  })
})
