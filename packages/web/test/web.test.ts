import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ANONYMOUS_PRINCIPAL, AuthorizationError, type RequestContext } from '@comlino/base'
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
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    await loader.registerModule({ id: 'example.module', root: moduleRoot })
    expect(loader.listModules()).toEqual([{ id: 'example.module', pages: 1 }])
    expect(loader.page('module.home')).toBeTruthy()
  })

  it('validates a resource root for the CLI', async () => {
    const dir = await root()
    expect(await validateResourceRoot(dir)).toMatchObject({ valid: true, pages: 3 })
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
      navigation: { visible: async (resources) => [{ code: 'home', resource: 'console.home:read', allowed: resources.has('console.home:read') }] },
      permissions: { effectiveResourceCodes: async () => allowed }
    })
    const anonymous = await host.bootstrap(context())
    expect(anonymous.user.anonymous).toBe(true)
    expect(anonymous.menus).toEqual([{ code: 'home', resource: 'console.home:read', allowed: false }])
    await expect(host.page('crm.customer.list', context())).rejects.toThrow(AuthorizationError)
    const user = context({ id: 'u1', kind: 'user' })
    const page = await host.page('crm.customer.list', user)
    expect(page.page.id).toBe('crm.customer.list')
    await expect(host.page('console.home', context({ id: 'u1', kind: 'user' }))).resolves.toBeTruthy()
    allowed = new Set()
    const sitemap = await host.sitemap(user)
    expect(sitemap).toHaveLength(1)
  })

  it('returns not found for unknown pages', async () => {
    const dir = await root()
    const loader = new PactorResourceLoader()
    await loader.load(dir)
    const host = new WebHostService({ applicationId: 'app', loader })
    await expect(host.page('missing', context({ id: 'u1', kind: 'user' }))).rejects.toThrow(/NOT_FOUND/)
  })
})
