import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ANONYMOUS_PRINCIPAL, AuthenticationError, type RequestContext } from '@comlino/base'
import type { AccessPolicy } from '@comlino/service'
import { PactorResourceLoader, WebHostService, filterPage } from '@comlino/web'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

/** Routes the fake API registry exposes for `access.requests` resolution. */
const ROUTES: Record<string, AccessPolicy> = {
  'POST /api/iam/roles': { type: 'resource', resource: 'iam.role:create', scope: 'tenant' },
  'GET /api/iam/roles': { type: 'resource', resource: 'iam.role:list', scope: 'tenant' }
}

function routeAccess(method: string, path: string): AccessPolicy | undefined {
  return ROUTES[`${method.toUpperCase()} ${path}`]
}

function context(principal = ANONYMOUS_PRINCIPAL): RequestContext {
  return {
    applicationId: 'app',
    realm: 'admin',
    requestId: 'r',
    traceId: 't',
    principal,
    scope: { type: 'system' },
    locale: 'en-US',
    timezone: 'UTC'
  }
}

const user = { id: 'u1', kind: 'user' as const }

async function root(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-filter-'))
  dirs.push(dir)
  await mkdir(join(dir, 'pages'), { recursive: true })
  await mkdir(join(dir, 'fragments'), { recursive: true })
  await writeFile(
    join(dir, 'pages', 'roles.page.yaml'),
    `dsl: '1.0'
page:
  id: roles.list
  title: Roles
access:
  type: resource
  resource: iam.role:list
body:
  type: Page
  children:
    - type: Button
      access:
        requests:
          - { method: POST, url: /api/iam/roles }
      props:
        text: New role
    - type: Button
      access:
        resource: iam.role:delete
      props:
        text: Delete role
    - type: Button
      props:
        text: Refresh
    - type: Table
      access:
        fields:
          - code
          - name
          - name: tenantId
            resource: tenant.tenant:read
      props:
        columns:
          - title: Code
            dataIndex: code
          - title: Name
            dataIndex: name
          - title: Tenant
            dataIndex: tenantId
`
  )
  await writeFile(
    join(dir, 'pages', 'public.page.yaml'),
    `dsl: '1.0'
page:
  id: public.page
access:
  type: public
body:
  type: Page
  children:
    - type: FragmentRef
      props:
        id: shared
`
  )
  await writeFile(
    join(dir, 'fragments', 'secret.yaml'),
    `id: secret
type: Page
`
  )
  await writeFile(
    join(dir, 'fragments', 'shared.yaml'),
    `id: shared
type: Text
props:
  text: Shared header
`
  )
  await writeFile(
    join(dir, 'sitemap.yaml'),
    `pages:
  - id: roles.list
    path: /roles
    resource: some.menu:read
  - id: public.page
    path: /public
`
  )
  return dir
}

describe('page DSL filtering', () => {
  it('drops buttons whose request needs a resource the caller lacks', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.role:list']) },
      routeAccess: { accessOf: routeAccess }
    })

    const resource = await host.pageResource('roles.list', context(user))
    const children = (resource.schema.body as { children: Array<{ type: string; props: Record<string, unknown> }> })
      .children
    const texts = children.filter((node) => node.type === 'Button').map((node) => node.props.text)
    // `iam.role:list` renders the page but not the create/delete buttons.
    expect(texts).toEqual(['Refresh'])
  })

  it('keeps buttons the caller may use and marks them with a native permission code', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: {
        effectiveResourceCodes: async () => new Set(['iam.role:list', 'iam.role:create'])
      },
      routeAccess: { accessOf: routeAccess }
    })

    const resource = await host.pageResource('roles.list', context(user))
    const children = (resource.schema.body as unknown as { children: Array<Record<string, unknown>> }).children
    const created = children.find((node) => (node.props as Record<string, unknown>)?.text === 'New role')
    expect(created?.permission).toBe('iam.role:create')
    expect(created).not.toHaveProperty('access')
  })

  it('trims table columns to the declared field whitelist', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.role:list']) },
      routeAccess: { accessOf: routeAccess }
    })

    const resource = await host.pageResource('roles.list', context(user))
    const children = (resource.schema.body as unknown as { children: Array<Record<string, unknown>> }).children
    const table = children.find((node) => node.type === 'Table')
    const columns = (table?.props as { columns: Array<{ dataIndex: string }> }).columns
    expect(columns.map((column) => column.dataIndex)).toEqual(['code', 'name'])
  })

  it('fails closed when a declared request matches no API route', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.role:list', 'iam.role:create']) },
      // No route lookup: an unresolved request must never render a live button.
      routeAccess: { accessOf: () => undefined }
    })

    const resource = await host.pageResource('roles.list', context(user))
    const children = (resource.schema.body as unknown as { children: Array<Record<string, unknown>> }).children
    const texts = children
      .filter((node) => node.type === 'Button')
      .map((node) => (node.props as { text: string }).text)
    expect(texts).toEqual(['Refresh'])
  })

  it('does not leak the host access key into the serialized DSL', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.role:list', 'iam.role:create']) },
      routeAccess: { accessOf: routeAccess }
    })
    const resource = await host.pageResource('roles.list', context(user))
    expect(JSON.stringify(resource.schema)).not.toContain('"access"')
  })

  it('strips access from actions and honours the denied strategy', () => {
    const result = filterPage(
      {
        dsl: '1.0',
        body: {
          type: 'Page',
          children: [
            {
              type: 'Button',
              access: { resource: 'iam.role:delete', denied: 'disabled' },
              props: { text: 'Delete' }
            },
            {
              type: 'Form',
              events: {
                onSubmit: [
                  { action: 'request', access: { resource: 'iam.role:create' }, params: {} },
                  { action: 'reload', params: {} }
                ]
              }
            }
          ]
        }
      },
      { permissions: new Set(['iam.role:list']), routeAccess }
    )
    const children = (result.page.body as { children: Array<Record<string, unknown>> }).children
    expect((children[0]?.props as { disabled: boolean }).disabled).toBe(true)
    const actions = (children[1]?.events as { onSubmit: Array<{ action: string }> }).onSubmit
    expect(actions.map((action) => action.action)).toEqual(['reload'])
    expect(result.filtered).toBe(2)
  })

  it('removes a button whose click chain fires a denied request', () => {
    // The Button declares no `access`: its handler is what decides. This is the
    // Java action-access behaviour — a control that exists only to fire a denied
    // request is removed, not left to fail on click.
    const result = filterPage(
      {
        dsl: '1.0',
        body: {
          type: 'Page',
          children: [
            {
              type: 'Button',
              props: { text: 'Create' },
              events: {
                onClick: [
                  { action: 'overlay.open', params: { overlay: { type: 'modal', content: {
                    type: 'Form',
                    events: { onSubmit: [{ action: 'request', params: { method: 'POST', url: '/api/iam/roles' } }] }
                  } } } }
                ]
              }
            },
            {
              type: 'Button',
              props: { text: 'Refresh' },
              events: { onClick: [{ action: 'request', params: { method: 'GET', url: '/api/iam/roles' } }] }
            }
          ]
        }
      },
      { permissions: new Set(['iam.role:list']), routeAccess }
    )
    const children = (result.page.body as { children: Array<Record<string, unknown>> }).children
    expect(children.map((node) => (node.props as { text: string }).text)).toEqual(['Refresh'])
    // Two nodes are removed: the create button and the denied form inside its modal.
    expect(result.filtered).toBe(2)
  })

  it('disables a form whose submit is denied but keeps it readable', () => {
    const result = filterPage(
      {
        dsl: '1.0',
        body: {
          type: 'Form',
          props: { name: 'roleCreate' },
          events: {
            onSubmit: [{ action: 'request', params: { method: 'POST', url: '/api/iam/roles' } }]
          }
        }
      },
      { permissions: new Set(['iam.role:list']), routeAccess }
    )
    const form = result.page.body as unknown as { type: string; props: { disabled: boolean } }
    expect(form.type).toBe('Form')
    expect(form.props.disabled).toBe(true)
  })

  it('resolves a call reference to the named action it fires', () => {
    const result = filterPage(
      {
        dsl: '1.0',
        actions: {
          createRole: [{ action: 'request', params: { method: 'POST', url: '/api/iam/roles' } }]
        },
        body: {
          type: 'Button',
          props: { text: 'Create' },
          events: { onClick: [{ action: 'call', params: { action: 'createRole' } }] }
        }
      },
      { permissions: new Set(['iam.role:list']), routeAccess }
    )
    // The named action's request is denied, so the button that calls it is gone;
    // the page keeps a valid (empty) root so the DSL still validates.
    expect(result.page.body).toEqual({ type: 'Page' })
    expect(result.filtered).toBe(1)
  })

  it('drops a page data source whose endpoint is denied', () => {
    const result = filterPage(
      {
        dsl: '1.0',
        page: { id: 'roles.list' },
        dataSources: {
          roles: { type: 'http', autoLoad: true, request: { method: 'GET', url: '/api/iam/roles' } },
          create: { type: 'http', autoLoad: true, request: { method: 'POST', url: '/api/iam/roles' } }
        },
        body: { type: 'Page' }
      },
      { permissions: new Set(['iam.role:list']), routeAccess }
    )
    const sources = (result.page as { dataSources: Record<string, unknown> }).dataSources
    expect(Object.keys(sources)).toEqual(['roles'])
  })
})

describe('menu visibility follows page access', () => {  it('combines the menu resource with the page resource instead of replacing it', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    // The menu declares a resource the caller holds, but the page itself needs
    // one they do not: the menu entry must still disappear.
    const host = new WebHostService({
      applicationId: 'app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['some.menu:read']) },
      routeAccess: { accessOf: routeAccess }
    })
    const sitemap = await host.mergedSitemap(context(user))
    expect(sitemap.pages.map((page) => page.id)).not.toContain('roles.list')
  })
})

describe('fragment authorization', () => {
  it('rejects fragments to anonymous callers unless a public page references them', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({ applicationId: 'app', loader })

    await expect(host.fragmentResource('secret', context())).rejects.toThrow(AuthenticationError)
    // `shared` is referenced by a public page, so an anonymous caller may fetch
    // it; `secret` is not referenced by anything public.
    await expect(host.fragmentResource('shared', context())).resolves.toMatchObject({
      resourceType: 'fragment',
      id: 'shared'
    })
    await expect(host.fragmentResource('missing', context())).rejects.toThrow(/NOT_FOUND/)
    await expect(host.fragmentResource('secret', context(user))).resolves.toMatchObject({
      resourceType: 'fragment',
      id: 'secret'
    })
  })
})
