import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ComlinoApplication } from '@comlino/core/runtime'
import { createWorkspacePortalApp } from '../src/server/app.js'

if (!process.env.COMLINO_MASTER_KEY) {
  process.env.COMLINO_MASTER_KEY = Buffer.alloc(32, 17).toString('base64')
}
if (!process.env.PORTAL_AUTH_KEY) {
  process.env.PORTAL_AUTH_KEY = Buffer.alloc(32, 18).toString('base64')
}

interface InjectResponse {
  statusCode: number
  headers: Record<string, string | string[] | undefined>
  body: string
  json(): any
}

interface HttpLike {
  inject(input: Record<string, unknown>): Promise<InjectResponse>
}

type Jar = Map<string, string>

function storeCookies(jar: Jar, response: InjectResponse): void {
  const raw = response.headers['set-cookie']
  const entries = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
  for (const entry of entries) {
    const [pair, ...attrs] = entry.split(';')
    const text = pair?.trim() ?? ''
    const index = text.indexOf('=')
    if (index <= 0) continue
    const name = text.slice(0, index)
    const value = text.slice(index + 1)
    const expired = attrs.some((attr) => /^max-age=0$/i.test(attr.trim()))
    if (value === '' || expired) jar.delete(name)
    else jar.set(name, value)
  }
}

async function call(
  http: HttpLike,
  jar: Jar,
  method: string,
  url: string,
  body?: unknown
): Promise<InjectResponse> {
  const headers: Record<string, string> = { accept: 'application/json' }
  const cookie = [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
  if (cookie !== '') headers.cookie = cookie
  const csrf = jar.get('comlino_csrf')
  if (csrf && method !== 'GET' && method !== 'HEAD') headers['x-comlino-csrf'] = csrf
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await http.inject({
    method,
    url,
    headers,
    ...(body !== undefined ? { payload: JSON.stringify(body) } : {})
  })
  storeCookies(jar, response)
  return response
}

async function registerAndLogin(http: HttpLike, username: string, displayName: string): Promise<{ jar: Jar; id: string }> {
  const jar: Jar = new Map()
  const registered = await call(http, jar, 'POST', '/api/auth/register', {
    username,
    password: 'correct horse battery',
    displayName
  })
  expect(registered.statusCode).toBe(201)
  const id = registered.json().data.id as string
  const login = await call(http, jar, 'POST', '/api/auth/login', {
    username,
    password: 'correct horse battery'
  })
  expect(login.statusCode).toBe(200)
  return { jar, id }
}

describe('workspace portal roles, operations and report end-to-end', () => {
  let app: ComlinoApplication
  let http: HttpLike

  beforeAll(async () => {
    app = await createWorkspacePortalApp({
      listen: false,
      createSchema: true,
      loadExtensions: true,
      memory: true
    })
    await app.start()
    http = app.ctx.get('http') as unknown as HttpLike
  })

  afterAll(async () => {
    await app?.stop()
  })

  it('isolates workspace report and enforces role-based buttons and APIs', async () => {
    const alice = await registerAndLogin(http, 'alice', 'Alice')
    const tenants = await call(http, alice.jar, 'GET', '/api/tenants')
    const tenantId = tenants.json().data[0].id as string
    expect(typeof tenantId).toBe('string')

    const workspaceA = await call(http, alice.jar, 'POST', '/api/workspaces', { name: 'Alpha 空间', code: 'alpha' })
    expect(workspaceA.statusCode).toBe(201)
    const workspaceAId = workspaceA.json().data.id as string
    const workspaceB = await call(http, alice.jar, 'POST', '/api/workspaces', { name: 'Beta 空间', code: 'beta' })
    expect(workspaceB.statusCode).toBe(201)
    const workspaceBId = workspaceB.json().data.id as string

    // Alice enters workspace A as a workspace member and assigns herself admin.
    expect((await call(http, alice.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceAId })).statusCode).toBe(200)
    expect((await call(http, alice.jar, 'PUT', `/api/workspaces/${workspaceAId}/members/${alice.id}`)).statusCode).toBe(200)
    expect(
      (await call(http, alice.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceAId}/member-roles/${alice.id}`, {
        role: 'workspace-admin'
      })).statusCode
    ).toBe(200)
    expect((await call(http, alice.jar, 'GET', `/api/modules/example.workspace.demo/workspaces/${workspaceAId}/report`)).statusCode).toBe(200)
    expect(
      (await call(http, alice.jar, 'POST', `/api/modules/example.workspace.demo/workspaces/${workspaceAId}/notes`, {
        title: 'Alpha note',
        content: 'Only alpha'
      })).statusCode
    ).toBe(201)

    // Alice prepares workspace B and adds Bob as a viewer there.
    expect((await call(http, alice.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceBId })).statusCode).toBe(200)
    expect((await call(http, alice.jar, 'PUT', `/api/workspaces/${workspaceBId}/members/${alice.id}`)).statusCode).toBe(200)
    expect(
      (await call(http, alice.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/member-roles/${alice.id}`, {
        role: 'workspace-admin'
      })).statusCode
    ).toBe(200)

    const bob = await registerAndLogin(http, 'bob', 'Bob')
    expect((await call(http, alice.jar, 'PUT', `/api/workspaces/${workspaceBId}/members/${bob.id}`)).statusCode).toBe(200)
    expect(
      (await call(http, alice.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/member-roles/${bob.id}`, {
        role: 'workspace-viewer'
      })).statusCode
    ).toBe(200)

    // Bob in workspace B: viewer can see report/list but cannot create notes or manage roles.
    expect((await call(http, bob.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceBId })).statusCode).toBe(200)
    const reportB = await call(http, bob.jar, 'GET', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/report`)
    expect(reportB.statusCode).toBe(200)
    expect(reportB.json().data.workspaceId).toBe(workspaceBId)
    expect((await call(http, bob.jar, 'GET', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/notes`)).statusCode).toBe(200)
    expect(
      (await call(http, bob.jar, 'POST', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/notes`, {
        title: 'Forbidden',
        content: 'viewer cannot create'
      })).statusCode
    ).toBe(403)
    expect(
      (await call(http, bob.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/member-roles/${alice.id}`, {
        role: 'workspace-viewer'
      })).statusCode
    ).toBe(403)

    // Page node filtering: viewer does not receive the create-note form.
    const viewerPage = await call(http, bob.jar, 'GET', '/api/pages/example.workspace.demo:workspace-operations')
    expect(viewerPage.statusCode).toBe(200)
    expect(JSON.stringify(viewerPage.json())).not.toContain('noteCreate')

    // Sitemap in B includes workspace report; switching Bob to workspace A (non-member) hides it.
    const bobSitemapB = await call(http, bob.jar, 'GET', '/api/sitemap')
    expect(bobSitemapB.json().pages.map((page: { id: string }) => page.id)).toContain(
      'example.workspace.demo:workspace-report'
    )
    expect((await call(http, bob.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceAId })).statusCode).toBe(200)
    expect(
      (await call(http, bob.jar, 'GET', `/api/modules/example.workspace.demo/workspaces/${workspaceAId}/report`)).statusCode
    ).toBe(404)
    const bobSitemapA = await call(http, bob.jar, 'GET', '/api/sitemap')
    expect(bobSitemapA.json().pages.map((page: { id: string }) => page.id)).not.toContain(
      'example.workspace.demo:workspace-report'
    )
    expect((await call(http, bob.jar, 'GET', '/api/pages/example.workspace.demo:workspace-report')).statusCode).toBe(403)

    // Alice (admin) receives the create form on the operations page.
    expect((await call(http, alice.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceAId })).statusCode).toBe(200)
    const adminPage = await call(http, alice.jar, 'GET', '/api/pages/example.workspace.demo:workspace-operations')
    expect(JSON.stringify(adminPage.json())).toContain('noteCreate')

    // Role promotion changes API capability: Bob becomes workspace-member and can create notes.
    expect((await call(http, alice.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceBId })).statusCode).toBe(200)
    expect(
      (await call(http, alice.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/member-roles/${bob.id}`, {
        role: 'workspace-member'
      })).statusCode
    ).toBe(200)
    expect((await call(http, bob.jar, 'POST', '/api/auth/scope', { tenantId, workspaceId: workspaceBId })).statusCode).toBe(200)
    expect(
      (await call(http, bob.jar, 'POST', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/notes`, {
        title: 'Bob note',
        content: 'Member can create'
      })).statusCode
    ).toBe(201)
    expect(
      (await call(http, bob.jar, 'PUT', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/member-roles/${alice.id}`, {
        role: 'workspace-viewer'
      })).statusCode
    ).toBe(403)

    // Report data is scoped to B and includes Bob's note.
    const reportBAfter = await call(http, alice.jar, 'GET', `/api/modules/example.workspace.demo/workspaces/${workspaceBId}/report`)
    expect(reportBAfter.json().data.totalNotes).toBe(1)
    expect(reportBAfter.json().data.latestNotes[0].title).toBe('Bob note')
  })
})
