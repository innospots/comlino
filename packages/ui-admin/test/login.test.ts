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
  it('ships the backdrop login variant with a brand panel on the left', () => {
    const page = parse(
      readFileSync(join(packageRoot, 'yaml', 'pages', 'login.page.yaml'), 'utf8')
    ) as { body: { type: string; props: Record<string, unknown> } }

    expect(page.body.type).toBe('Login')
    expect(page.body.props).toMatchObject({
      layout: 'backdrop',
      brandSide: 'left',
      decor: true
    })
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
    const serialized = JSON.stringify(onSubmit)
    expect(serialized).toContain('passwordChangeRequired')
    expect(serialized).toContain('passwordExpired')
    expect(serialized).toContain('/change-password')
  })

  it('ships a public change-password page that changes via the auth API and returns to login', async () => {
    const page = parse(
      readFileSync(join(packageRoot, 'yaml', 'pages', 'change-password.page.yaml'), 'utf8')
    ) as {
      access?: { type?: string }
      body: { children?: Array<Record<string, unknown>> }
    }
    expect(page.access).toEqual({ type: 'public' })
    const serialized = JSON.stringify(page.body)
    expect(serialized).toContain('/api/auth/password')
    expect(serialized).toContain('currentPassword')
    expect(serialized).toContain('newPassword')
    expect(serialized).toContain('confirmPassword')
    expect(serialized).toContain('"submit":true')
    expect(serialized).toContain('"to":"/login"')

    const loader = await adminModule()
    expect(loader.page('comlino.admin.change-password')?.access).toEqual({ type: 'public' })
    expect(loader.sitemapEntries()).toContainEqual(
      expect.objectContaining({ id: 'comlino.admin.change-password', path: '/admin/change-password' })
    )
    const host = new WebHostService({ applicationId: 'admin-app', loader })
    await expect(host.page('comlino.admin.change-password', context())).resolves.toBeTruthy()
  })
})
