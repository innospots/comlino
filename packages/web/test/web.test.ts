import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ANONYMOUS_PRINCIPAL, AuthenticationError, type RequestContext } from '@comlino/base'
import { PactorResourceLoader, WebHostService, validateResourceRoot } from '@comlino/web'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const page = (id: string, access?: unknown) => `dsl: '1.0'
page:
  id: ${id}
  title: ${id}
${access ? `access:\n  type: ${(access as { type: string }).type}\n${(access as { resource?: string }).resource ? `  resource: ${(access as { resource: string }).resource}\n` : ''}` : ''}body:
  type: Page
  props:
    title: ${id}
  children:
    - type: Button
      props:
        text: Hello
`

async function root(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-web-'))
  dirs.push(dir)
  await mkdir(join(dir, 'pages'), { recursive: true })
  await mkdir(join(dir, 'fragments'), { recursive: true })
  await writeFile(join(dir, 'pages', 'home.page.yaml'), page('console.home', { type: 'public' }))
  await writeFile(
    join(dir, 'pages', 'private.page.yaml'),
    page('crm.customer.list', { type: 'resource', resource: 'crm.customer:list' })
  )
  await writeFile(
    join(dir, 'sitemap.yaml'),
    `pages:
  - id: console.home
    path: /
    title: Home
  - id: crm.customer.list
    path: /customers
    resource: crm.customer:list
`
  )
  await writeFile(
    join(dir, 'fragments', 'header.yaml'),
    `id: header
type: Page
props:
  title: Header
`
  )
  await writeFile(
    join(dir, 'pages', 'fragment.page.yaml'),
    `dsl: '1.0'
page:
  id: console.fragment
body:
  type: FragmentRef
  props:
    id: header
`
  )
  return dir
}

function context(principal = ANONYMOUS_PRINCIPAL): RequestContext {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal,
    scope: { type: 'tenant', tenantId: 't1' },
    locale: 'en-US',
    timezone: 'UTC'
  }
}

describe('pactor resource loader', () => {
  it('loads pages, sitemap and fragments', async () => {
    const dir = await root()
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    expect(loader.listPages()).toHaveLength(3)
    expect(loader.sitemapEntries()).toHaveLength(2)
    expect(loader.fragment('header')).toMatchObject({ id: 'header' })
    const resolved = loader.resolveFragments(loader.page('console.fragment')!)
    expect(resolved.body).toMatchObject({ type: 'Page', props: { title: 'Header' } })
  })

  it('rejects duplicate page ids and unsafe DSL', async () => {
    const dir = await root()
    await writeFile(join(dir, 'pages', 'duplicate.page.yaml'), page('console.home'))
    await expect(new PactorResourceLoader().load(dir)).rejects.toThrow(/Duplicate page id/)
    const invalid = await mkdtemp(join(tmpdir(), 'comlino-web-'))
    dirs.push(invalid)
    await mkdir(join(invalid, 'pages'), { recursive: true })
    await writeFile(join(invalid, 'pages', 'bad.page.yaml'), `dsl: '2.0'\npage:\n  id: bad\nbody:\n  type: Page\n`)
    await expect(new PactorResourceLoader().load(invalid)).rejects.toThrow(/DSL/)
  })

  it('registers native Pactor module resources', async () => {
    const dir = await root()
    const moduleRoot = await mkdtemp(join(tmpdir(), 'comlino-module-'))
    dirs.push(moduleRoot)
    await mkdir(join(moduleRoot, 'yaml', 'pages'), { recursive: true })
    await writeFile(join(moduleRoot, 'yaml', 'pages', 'module.page.yaml'), page('module.home', { type: 'public' }))
    await writeFile(join(moduleRoot, 'yaml', 'sitemap.yaml'), 'pages:\n  - id: module.home\n    path: /module\n    title: Module\n')
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    await loader.registerModule({ id: 'example.module', root: moduleRoot })
    expect(loader.listModules()).toEqual([{ id: 'example.module', version: '0.0.0', pages: 1 }])
    expect(loader.page('module.home')).toBeTruthy()
    expect(loader.sitemapEntries()).toEqual(expect.arrayContaining([{ id: 'module.home', path: '/module', title: 'Module', resource: undefined }]))
  })

  it('preserves native Pactor state and dataSources for the client runtime', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'comlino-web-native-'))
    dirs.push(dir)
    await mkdir(join(dir, 'pages'), { recursive: true })
    await writeFile(join(dir, 'pages', 'native.page.yaml'), `dsl: '1.0'
page:
  id: native.page
  title: Native
access:
  type: public
state:
  pageNo: 1
dataSources:
  rows:
    type: http
    autoLoad: true
    request:
      method: GET
      url: /api/native
body:
  type: Page
  children:
    - type: Table
      props:
        dataSource: \${data.rows}
`)
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    const loaded = loader.page('native.page')
    expect(loaded?.state).toEqual({ pageNo: 1 })
    expect(loaded?.dataSources).toMatchObject({ rows: { type: 'http', autoLoad: true } })
  })

  it('validates a resource root for the CLI', async () => {
    const dir = await root()
    expect(await validateResourceRoot(dir)).toMatchObject({ valid: true, pages: 3 })
    expect(await validateResourceRoot(join(dir, 'missing'))).toMatchObject({ valid: false })
  })

  it('rejects missing, symlinked and unsafe resource files', async () => {
    const dir = await root()
    await expect(new PactorResourceLoader().load(join(dir, 'missing'))).rejects.toThrow(/does not exist/)
    const link = join(dir, 'linked-root')
    await symlink(dir, link)
    await expect(new PactorResourceLoader().load(link)).rejects.toThrow(/real directory/)
    await writeFile(
      join(dir, 'sitemap.yaml'),
      `pages:\n  - id: console.home\n    path: /home/\n  - id: console.other\n    path: /home\n`
    )
    await expect(new PactorResourceLoader().load(dir)).rejects.toThrow(/Duplicate sitemap/)
    await writeFile(
      join(dir, 'pages', 'bad-resource.page.yaml'),
      page('bad.resource', { type: 'resource', resource: 'not-a-resource' })
    )
    await expect(new PactorResourceLoader().load(dir)).rejects.toThrow(/resource code/)
  })

  it('rejects invalid fragment references', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'comlino-web-fragment-'))
    dirs.push(dir)
    await mkdir(join(dir, 'pages'), { recursive: true })
    await writeFile(join(dir, 'pages', 'bad.page.yaml'), `dsl: '1.0'\npage:\n  id: bad.fragment\nbody:\n  type: FragmentRef\n  props:\n    id: missing\n`)
    const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
    await loader.load(dir)
    expect(() => loader.resolveFragments(loader.page('bad.fragment')!)).toThrow(/Unknown fragment/)
  })
})

describe('web host', () => {
  it('filters menus and authorizes pages independently', async () => {
    const dir = await root()
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    let allowed = new Set(['crm.customer:list'])
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      pageResources: new Map([['crm.customer.list', 'crm.customer:list']]),
      permissions: { effectiveResourceCodes: async () => allowed }
    })
    // Anonymous: only the public page survives; the resource page is dropped.
    const anonymous = await host.mergedSitemap(context())
    expect(anonymous.user).toBeUndefined()
    expect(anonymous.pages.map((page) => page.id)).toEqual(['console.home'])
    // Authorization is independent from the sitemap: anonymous access to a
    // resource page is unauthenticated (401), not merely forbidden.
    await expect(host.page('crm.customer.list', context())).rejects.toThrow(AuthenticationError)

    const user = context({ id: 'u1', kind: 'user' })
    const page = await host.page('crm.customer.list', user)
    expect(page.page.id).toBe('crm.customer.list')
    await expect(host.page('console.home', context({ id: 'u1', kind: 'user' }))).resolves.toBeTruthy()

    // With the resource granted, the page and its menu entry become visible.
    const granted = await host.mergedSitemap(user)
    expect(granted.pages.map((entry) => entry.id)).toEqual(['console.home', 'crm.customer.list'])
    expect(granted.user?.id).toBe('u1')
    expect(granted.permissions).toEqual(['crm.customer:list'])

    allowed = new Set()
    const revoked = await host.sitemap(user)
    expect(revoked).toHaveLength(1)
    const revokedMerged = await host.mergedSitemap(user)
    expect(revokedMerged.pages.map((entry) => entry.id)).toEqual(['console.home'])
  })

  it('returns not found for unknown pages', async () => {
    const dir = await root()
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    const host = new WebHostService({ applicationId: 'app', loader })
    await expect(host.page('missing', context({ id: 'u1', kind: 'user' }))).rejects.toThrow(/NOT_FOUND/)
  })
})
