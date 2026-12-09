import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { ANONYMOUS_PRINCIPAL, type RequestContext } from '@comlino/base'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

function context(): RequestContext {
  return {
    applicationId: 'admin-app',
    realm: 'admin',
    requestId: 'test',
    traceId: 'test',
    principal: ANONYMOUS_PRINCIPAL,
    scope: { type: 'system' },
    locale: 'zh-CN',
    timezone: 'UTC'
  }
}

async function adminModule(): Promise<PactorResourceLoader> {
  const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
  await loader.registerModule({ id: '@comlino/ui-admin', root: packageRoot })
  return loader
}

describe('admin login page', () => {
  it('ships the split login variant with a brand panel on the left', () => {
    const page = parse(
      readFileSync(join(packageRoot, 'yaml', 'pages', 'login.page.yaml'), 'utf8')
    ) as { body: { type: string; props: Record<string, unknown> } }

    expect(page.body.type).toBe('Login')
    expect(page.body.props).toMatchObject({
      layout: 'split',
      brandSide: 'left',
      authVariant: 'card'
    })
    // The split ratio is clamped to 0.2–0.8 by the block; asserting the range
    // keeps a typo (e.g. 48 instead of 0.48) from silently falling back.
    const ratio = page.body.props.brandRatio as number
    expect(ratio).toBeGreaterThanOrEqual(0.2)
    expect(ratio).toBeLessThanOrEqual(0.8)
    expect(page.body.props.brand).toMatchObject({ name: expect.any(String) })
  })

  it('is public and routable for anonymous visitors', async () => {
    const loader = await adminModule()
    const page = loader.page('comlino.admin.login')
    expect(page?.access).toEqual({ type: 'public' })
    expect(loader.sitemapEntries()).toContainEqual(
      expect.objectContaining({ id: 'comlino.admin.login', path: '/admin/login' })
    )

    const host = new WebHostService({ applicationId: 'admin-app', loader })
    const sitemap = await host.mergedSitemap(context())
    expect(sitemap.pages.map((entry) => entry.id)).toContain('comlino.admin.login')

    // Page authorization is independent from the sitemap: the login page must
    // be fetchable without a session, otherwise the redirect target 401s.
    await expect(host.page('comlino.admin.login', context())).resolves.toBeTruthy()
  })

  it('drives login through DSL events instead of a built-in request', () => {
    const page = parse(
      readFileSync(join(packageRoot, 'yaml', 'pages', 'login.page.yaml'), 'utf8')
    ) as { body: { events?: Record<string, unknown[]> } }
    const onSubmit = page.body.events?.onSubmit ?? []
    expect(onSubmit.some((action) => (action as { action?: string }).action === 'request')).toBe(true)
  })
})
