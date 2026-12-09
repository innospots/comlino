import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const yamlRoot = join(appRoot, 'src', 'server', 'yaml')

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

describe('admin shell sitemap', () => {
  it('serves only shell pages to anonymous visitors', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context(anonymous))
    expect(sitemap.pages.map((page) => page.id)).toEqual([
      'example-admin-home',
      'example-admin-login'
    ])
    expect(sitemap.menus.map((menu) => menu.id)).toEqual(['home', 'login'])
  })

  it('keeps the module page out of the admin shell until the module is installed', async () => {
    const loader = await appResources()
    const host = new WebHostService({ applicationId: 'example.admin-portal', loader })
    const sitemap = await host.mergedSitemap(context({ id: 'admin', kind: 'user' }))
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('profile')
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
    // Unnamespaced ids are either app shell pages or framework console pages
    // contributed by @comlino/ui-console / @comlino/ui-admin.
    expect(
      referenced
        .filter((pageId) => !pageId.includes(':'))
        .every((pageId) => pageIds.has(pageId) || pageId.startsWith('comlino.'))
    ).toBe(true)
    expect(referenced).toContain('example.profile.admin:preferences')
  })
})
