import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ComlinoApplication } from '@comlino/core/runtime'
import { createMultiTenantPortalApp } from '../src/server/app.js'

if (!process.env.COMLINO_MASTER_KEY) {
  process.env.COMLINO_MASTER_KEY = Buffer.alloc(32, 7).toString('base64')
}
if (!process.env.PORTAL_AUTH_KEY) {
  process.env.PORTAL_AUTH_KEY = Buffer.alloc(32, 8).toString('base64')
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
  body?: unknown,
  extraHeaders: Record<string, string> = {}
): Promise<InjectResponse> {
  const headers: Record<string, string> = { accept: 'application/json', ...extraHeaders }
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

async function sessionRow(
  app: ComlinoApplication,
  userId: string
): Promise<{ tenant_id?: string; workspace_id?: string; project_id?: string; scope_version?: number } | undefined> {
  const db = app.ctx.get('database') as unknown as {
    raw: { em: { getConnection(): { execute(sql: string, params?: unknown[]): Promise<unknown> } } }
  }
  const rows = (await db.raw.em.getConnection().execute(
    'select tenant_id, workspace_id, project_id, scope_version from ptl_session where user_id = ? order by created_at desc limit 1',
    [userId]
  )) as Array<{ tenant_id?: string; workspace_id?: string; project_id?: string; scope_version?: number }>
  return rows[0]
}

describe('multi-tenant portal example end-to-end', () => {
  let app: ComlinoApplication
  let http: HttpLike

  beforeAll(async () => {
    app = await createMultiTenantPortalApp({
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

  it('supports register/login, tenant creation, switching, product isolation and invitations', async () => {
    const aliceJar: Jar = new Map()
    const registerAlice = await call(http, aliceJar, 'POST', '/api/auth/register', {
      username: 'alice-mt',
      password: 'correct horse battery',
      displayName: 'Alice'
    })
    expect(registerAlice.statusCode).toBe(201)
    const aliceId = registerAlice.json().data.id as string

    const loginAlice = await call(http, aliceJar, 'POST', '/api/auth/login', {
      username: 'alice-mt',
      password: 'correct horse battery'
    })
    expect(loginAlice.statusCode).toBe(200)
    expect(loginAlice.json().data.dataScope).toEqual({ level: 'none', version: 0 })
    expect(aliceJar.has('comlino_tenant')).toBe(false)

    const noTenants = await call(http, aliceJar, 'GET', '/api/tenants')
    expect(noTenants.json().data).toEqual([])

    const createdA = await call(http, aliceJar, 'POST', '/api/tenants', {
      name: 'Alpha 企业',
      code: 'alpha',
      type: 'ENTERPRISE'
    })
    expect(createdA.statusCode).toBe(201)
    const tenantA = createdA.json().data.id as string

    const switchedA = await call(http, aliceJar, 'POST', '/api/auth/scope', { tenantId: tenantA })
    expect(switchedA.statusCode).toBe(200)
    expect(switchedA.json().data.scope).toEqual({ type: 'tenant', tenantId: tenantA })
    expect(switchedA.json().data.dataScope).toMatchObject({ level: 'tenant', tenantId: tenantA })
    expect(aliceJar.get('comlino_tenant')).toBe(tenantA)
    expect(await sessionRow(app, aliceId)).toMatchObject({
      tenant_id: tenantA,
      workspace_id: null,
      project_id: null,
      scope_version: 1
    })

    const productA = await call(http, aliceJar, 'POST', '/api/modules/example.multi-tenant.demo/products', {
      name: 'Alpha Risk API',
      description: 'Only visible in Alpha'
    })
    expect(productA.statusCode).toBe(201)
    const listA = await call(http, aliceJar, 'GET', '/api/modules/example.multi-tenant.demo/products')
    expect(listA.json().data.map((row: { name: string }) => row.name)).toEqual(['Alpha Risk API'])

    const createdB = await call(http, aliceJar, 'POST', '/api/tenants', {
      name: 'Beta 企业',
      code: 'beta',
      type: 'ENTERPRISE'
    })
    expect(createdB.statusCode).toBe(201)
    const tenantB = createdB.json().data.id as string

    const switchedB = await call(http, aliceJar, 'POST', '/api/auth/scope', { tenantId: tenantB })
    expect(switchedB.statusCode).toBe(200)
    expect(aliceJar.get('comlino_tenant')).toBe(tenantB)
    expect(await sessionRow(app, aliceId)).toMatchObject({
      tenant_id: tenantB,
      scope_version: 2
    })

    const listB = await call(http, aliceJar, 'GET', '/api/modules/example.multi-tenant.demo/products')
    expect(listB.json().data).toEqual([])
    const productB = await call(http, aliceJar, 'POST', '/api/modules/example.multi-tenant.demo/products', {
      name: 'Beta Credit API'
    })
    expect(productB.statusCode).toBe(201)

    // A forged scope cookie does not change the session-backed tenant.
    const forged = await call(http, aliceJar, 'GET', '/api/modules/example.multi-tenant.demo/products', undefined, {
      cookie: `comlino_session=${aliceJar.get('comlino_session')}; comlino_tenant=${tenantA}`
    })
    expect(forged.statusCode).toBe(200)
    expect(forged.json().data.map((row: { name: string }) => row.name)).toEqual(['Beta Credit API'])

    // Alice switches back to Alpha and invites Bob.
    expect((await call(http, aliceJar, 'POST', '/api/auth/scope', { tenantId: tenantA })).statusCode).toBe(200)
    expect((await call(http, aliceJar, 'GET', '/api/modules/example.multi-tenant.demo/products')).json().data.map(
      (row: { name: string }) => row.name
    )).toEqual(['Alpha Risk API'])

    const invitation = await call(http, aliceJar, 'POST', `/api/tenants/${tenantA}/invitations`, {
      identity: 'bob-mt',
      roleTemplateRef: 'owner'
    })
    expect(invitation.statusCode).toBe(201)
    const token = invitation.json().data.token as string
    expect(typeof token).toBe('string')
    expect(token.length).toBeGreaterThan(10)

    // Bob registers, logs in, accepts the invitation, and only sees Alpha data.
    const bobJar: Jar = new Map()
    const registerBob = await call(http, bobJar, 'POST', '/api/auth/register', {
      username: 'bob-mt',
      password: 'correct horse battery',
      displayName: 'Bob'
    })
    expect(registerBob.statusCode).toBe(201)
    const bobId = registerBob.json().data.id as string
    expect((await call(http, bobJar, 'POST', '/api/auth/login', {
      username: 'bob-mt',
      password: 'correct horse battery'
    })).statusCode).toBe(200)
    expect((await call(http, bobJar, 'GET', '/api/tenants')).json().data).toEqual([])

    const accepted = await call(http, bobJar, 'POST', '/api/invitations/accept', { token })
    expect(accepted.statusCode).toBe(200)
    expect(accepted.json().data.tenantId).toBe(tenantA)

    const bobTenants = await call(http, bobJar, 'GET', '/api/tenants')
    expect(bobTenants.json().data.map((tenant: { id: string }) => tenant.id)).toEqual([tenantA])

    const bobSwitch = await call(http, bobJar, 'POST', '/api/auth/scope', { tenantId: tenantA })
    expect(bobSwitch.statusCode).toBe(200)
    expect((await call(http, bobJar, 'GET', '/api/modules/example.multi-tenant.demo/products')).json().data.map(
      (row: { name: string }) => row.name
    )).toEqual(['Alpha Risk API'])
    expect((await call(http, bobJar, 'POST', '/api/auth/scope', { tenantId: tenantB })).statusCode).toBe(404)
    expect(await sessionRow(app, bobId)).toMatchObject({ tenant_id: tenantA })

    // Logout clears the session/scope cookies; a new login starts with no tenant.
    const logout = await call(http, aliceJar, 'POST', '/api/auth/logout')
    expect(logout.statusCode).toBe(200)
    expect(aliceJar.has('comlino_session')).toBe(false)
    expect(aliceJar.has('comlino_tenant')).toBe(false)

    const relogin = await call(http, aliceJar, 'POST', '/api/auth/login', {
      username: 'alice-mt',
      password: 'correct horse battery'
    })
    expect(relogin.statusCode).toBe(200)
    expect(relogin.json().data.dataScope).toEqual({ level: 'none', version: 0 })
    expect(await sessionRow(app, aliceId)).toMatchObject({ tenant_id: null, scope_version: 0 })

    // Restoring the last tenant through the switch endpoint works after re-login.
    const restore = await call(http, aliceJar, 'POST', '/api/auth/scope', { tenantId: tenantA })
    expect(restore.statusCode).toBe(200)
    expect((await call(http, aliceJar, 'GET', '/api/modules/example.multi-tenant.demo/products')).json().data.map(
      (row: { name: string }) => row.name
    )).toEqual(['Alpha Risk API'])
  })
})
