import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities } from '@comlino/console'
import { TENANT_COOKIE, WORKSPACE_COOKIE, PROJECT_COOKIE, parseCookieHeader } from '@comlino/service/context'

const KEY = Buffer.alloc(32, 5).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 7).toString('base64')

function config(): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'test-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  }
  return new ConfigService(value, process.cwd())
}

async function setup(): Promise<{ app: ComlinoApplication; server: HttpServer }> {
  const app = new ComlinoApplication({
    applicationId: 'test-app',
    realm: 'portal',
    target: 'portal',
    config: config(),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: 'test-app', }),
      apiComponent(),
      httpComponent({
        listen: false,
        // Every console component that registers routes must settle before the
        // HTTP component freezes the registry.
        after: [
          'portalEndpoints',
          'identity',
          'iam',
          'tenants',
          'navigation',
          'dictionaries',
          'settings',
          'workspaces',
          'projects',
          'audit',
        ]
      })
    ],
    core: {
      security: {
        staticKey: { keyId: 'test', version: 1, key: KEY },
        authKeyRef: 'AUTH_KEY',
        env: { AUTH_KEY }
      },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return { app, server: app.ctx.get('http') as HttpServer }
}

/** Register + log in; returns the bearer token used for programmatic calls. */
async function login(server: HttpServer, username: string): Promise<string> {
  await server.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: 'correct horse battery', displayName: username }
  })
  const response = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password: 'correct horse battery' }
  })
  expect(response.statusCode).toBe(200)
  return response.json().data.token
}

async function createTenant(server: HttpServer, token: string, name: string, code: string): Promise<string> {
  const response = await server.inject({
    method: 'POST',
    url: '/api/tenants',
    headers: { authorization: `Bearer ${token}` },
    payload: { name, code }
  })
  expect(response.statusCode).toBe(201)
  return response.json().data.id
}

/** Turn the `set-cookie` header(s) of a response into a request `cookie` header. */
function cookieHeaderFrom(response: { headers: Record<string, string | string[] | undefined> }): string {
  const raw = response.headers['set-cookie']
  const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
  return values
    .map((entry) => entry.split(';')[0]?.trim())
    .filter((pair): pair is string => pair !== undefined && pair !== '' && !pair.endsWith('='))
    .join('; ')
}

describe('selected scope cookies', () => {
  it('switches scope by cookie so later requests need no selector header', async () => {
    const { app, server } = await setup()
    try {
      const token = await login(server, 'scopeuser')
      const tenantId = await createTenant(server, token, 'Cookie Co', 'cookie-co')

      const switched = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${token}` },
        payload: { tenantId }
      })
      expect(switched.statusCode).toBe(200)
      expect(switched.json().data.scope).toEqual({ type: 'tenant', tenantId })

      const cookies = cookieHeaderFrom(switched)
      expect(cookies).toContain(`${TENANT_COOKIE}=${tenantId}`)
      // Absent ids are cleared rather than left to a stale value.
      expect(cookies).not.toContain(`${WORKSPACE_COOKIE}=`)
      expect(cookies).not.toContain(`${PROJECT_COOKIE}=`)

      // Only the cookie: no `x-comlino-tenant`, no `x-comlino-scope`.
      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token}`, cookie: cookies }
      })
      expect(me.statusCode).toBe(200)
      expect(me.json().data.scope).toEqual({ type: 'tenant', tenantId })
      // The owner role was provisioned in this tenant, so the resources resolve.
      expect(me.json().data.permissions.length).toBeGreaterThan(0)
    } finally {
      await app.stop()
    }
  })

  it('refuses a tenant the caller is not a member of', async () => {
    const { app, server } = await setup()
    try {
      const alice = await login(server, 'alice-scope')
      const bob = await login(server, 'bob-scope')
      const aliceTenant = await createTenant(server, alice, 'Alice Co', 'alice-cookie')

      const denied = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${bob}` },
        payload: { tenantId: aliceTenant }
      })
      // 404, not 403: whether the tenant exists is not Bob's business.
      expect(denied.statusCode).toBe(404)

      // Same answer for a tenant id that does not exist at all.
      const unknown = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${bob}` },
        payload: { tenantId: 'tnt_missing' }
      })
      expect(unknown.statusCode).toBe(404)
    } finally {
      await app.stop()
    }
  })

  it('verifies the workspace/project chain inside the selected tenant', async () => {
    const { app, server } = await setup()
    try {
      const token = await login(server, 'chainuser')
      const tenantId = await createTenant(server, token, 'Chain Co', 'chain-co')
      const headers = { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId }

      const workspace = await server.inject({
        method: 'POST',
        url: '/api/workspaces',
        headers,
        payload: { code: 'ws-main', name: 'Main' }
      })
      expect(workspace.statusCode).toBe(201)
      const workspaceId = workspace.json().data.id

      const workspaceHeaders = { ...headers, 'x-comlino-workspace': workspaceId }
      const roles = await server.inject({ method: 'GET', url: '/api/iam/roles', headers })
      expect(roles.statusCode).toBe(200)
      const ownerRole = roles.json().data.find((role: { code: string }) => role.code === 'owner')
      expect(ownerRole).toBeDefined()
      const profile = await server.inject({ method: 'GET', url: '/api/auth/me', headers })
      const widerBinding = await server.inject({
        method: 'POST',
        url: '/api/iam/bindings',
        headers: workspaceHeaders,
        payload: {
          roleId: ownerRole.id,
          subjectType: 'user',
          subjectId: profile.json().data.id,
          scope: { type: 'tenant', tenantId }
        }
      })
      expect(widerBinding.statusCode).toBe(403)
      for (const method of ['GET', 'POST'] as const) {
        const mismatch = await server.inject({
          method,
          url: '/api/workspaces/another/projects',
          headers: workspaceHeaders,
          ...(method === 'POST' ? { payload: { code: 'wrong-parent', name: 'Wrong parent' } } : {})
        })
        expect(mismatch.statusCode).toBe(404)
      }

      const project = await server.inject({
        method: 'POST',
        url: `/api/workspaces/${workspaceId}/projects`,
        headers: { ...headers, 'x-comlino-workspace': workspaceId },
        payload: { code: 'p-main', name: 'Main Project' }
      })
      expect(project.statusCode).toBe(201)
      const projectId = project.json().data.id

      const projectScope = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${token}` },
        payload: { tenantId, workspaceId, projectId }
      })
      expect(projectScope.statusCode).toBe(200)
      expect(projectScope.json().data.scope).toEqual({
        type: 'project',
        tenantId,
        workspaceId,
        projectId
      })
      const projectCookies = cookieHeaderFrom(projectScope)
      expect(parseCookieHeader(projectCookies)).toEqual({
        [TENANT_COOKIE]: tenantId,
        [WORKSPACE_COOKIE]: workspaceId,
        [PROJECT_COOKIE]: projectId
      })

      // A project without its workspace cannot be addressed at all.
      const orphan = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${token}` },
        payload: { tenantId, projectId }
      })
      expect(orphan.statusCode).toBe(404)

      // Narrowing back to the tenant clears the deeper ids.
      const backToTenant = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${token}`, cookie: projectCookies },
        payload: { tenantId }
      })
      expect(backToTenant.statusCode).toBe(200)
      expect(backToTenant.json().data.scope).toEqual({ type: 'tenant', tenantId })
    } finally {
      await app.stop()
    }
  })

  it('does not authorize a forged cookie naming another tenant', async () => {
    const { app, server } = await setup()
    try {
      const alice = await login(server, 'forger-a')
      const bob = await login(server, 'forger-b')
      const aliceTenant = await createTenant(server, alice, 'Forge Co', 'forge-co')
      await createTenant(server, bob, 'Bob Forge Co', 'bob-forge-co')

      // Bob edits his own cookie. The cookie only *selects* a scope; membership is
      // re-checked per request, so the tenant boundary still holds.
      const forged = await server.inject({
        method: 'GET',
        url: `/api/tenants/${aliceTenant}`,
        headers: {
          authorization: `Bearer ${bob}`,
          cookie: `${TENANT_COOKIE}=${aliceTenant}`
        }
      })
      expect([403, 404]).toContain(forged.statusCode)
    } finally {
      await app.stop()
    }
  })

  it('does not carry one user\'s selection into the next login on the same browser', async () => {
    const { app, server } = await setup()
    try {
      const alice = await login(server, 'shared-a')
      const aliceTenant = await createTenant(server, alice, 'Alice Shared', 'alice-shared')
      const switched = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        headers: { authorization: `Bearer ${alice}` },
        payload: { tenantId: aliceTenant }
      })
      expect(switched.statusCode).toBe(200)

      // The browser now holds Alice's selection. Bob is registered and logs in
      // without the page having cleared anything.
      await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'shared-b', password: 'correct horse battery', displayName: 'Bob' }
      })
      const bobLogin = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        headers: { cookie: `${TENANT_COOKIE}=${aliceTenant}` },
        payload: { username: 'shared-b', password: 'correct horse battery' }
      })
      expect(bobLogin.statusCode).toBe(200)

      // Login must expire the inherited scope cookies, otherwise the first request
      // of the new session is evaluated in the previous user's tenant.
      const setCookie = bobLogin.headers['set-cookie']
      const entries = Array.isArray(setCookie) ? setCookie : [setCookie]
      expect(
        entries.some((entry) => String(entry).startsWith(`${TENANT_COOKIE}=;`) && /Max-Age=0/.test(String(entry)))
      ).toBe(true)

      // With the cleared header, the selection is empty rather than Alice's.
      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: {
          authorization: `Bearer ${bobLogin.json().data.token}`,
          cookie: `${TENANT_COOKIE}=`
        }
      })
      expect(me.json().data.scope).toEqual({ type: 'system' })
      expect(me.json().data.permissions).toEqual([])
    } finally {
      await app.stop()
    }
  })

  it('requires a session to switch', async () => {
    const { app, server } = await setup()
    try {
      const anonymous = await server.inject({
        method: 'POST',
        url: '/api/auth/scope',
        payload: { tenantId: 'tnt_whatever' }
      })
      expect(anonymous.statusCode).toBe(401)
    } finally {
      await app.stop()
    }
  })
})
