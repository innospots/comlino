import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { Context } from 'cordis'
import { randomUUID } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { issueAuthorizationContext } from '@comlino/service'
import {
  apiComponent,
  httpComponent,
  type ApiRegistry,
  type HttpServer
} from '@comlino/service'
import {
  consoleEntities,
} from '@comlino/console'

const KEY = Buffer.alloc(32, 5).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 6).toString('base64')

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

async function setup() {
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
        ],
        docs: { enabled: true, title: 'Console' }
      })
    ],
    core: {
      security: {
        staticKey: { keyId: 'test', version: 1, key: KEY },
        authKeyRef: 'AUTH_KEY',
        env: { AUTH_KEY }
      },
      database: {
        memory: true,
        createSchema: true,
        entities: consoleEntities('portal', portalRealmEntities)
      }
    }
  })
  await app.start()
  return app
}

async function http(app: ComlinoApplication) {
  return app.ctx.get('http') as HttpServer
}

async function registerAndLogin(server: HttpServer, username: string): Promise<{ token: string; userId: string }> {
  const register = await server.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: 'correct horse battery', displayName: username }
  })
  expect(register.statusCode).toBe(201)
  const userId = register.json().data.id
  const login = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password: 'correct horse battery' }
  })
  expect(login.statusCode).toBe(200)
  return { token: login.json().data.token, userId }
}

describe('console portal application', () => {
  it('registers, logs in, creates a tenant and resolves owner authorization', async () => {
    const app = await setup()
    try {
      const server = await http(app)
      const { token, userId } = await registerAndLogin(server, 'alice')
      const unauthorized = await server.inject({ method: 'GET', url: '/api/iam/roles' })
      expect(unauthorized.statusCode).toBe(401)

      const createTenant = await server.inject({
        method: 'POST',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Acme', code: 'acme' }
      })
      expect(createTenant.statusCode).toBe(201)
      const tenantId = createTenant.json().data.id
      expect(createTenant.json().data.ownerMembershipId).toBeTruthy()

      const tenants = await server.inject({
        method: 'GET',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId }
      })
      expect(tenants.statusCode).toBe(200)
      expect(tenants.json().data.map((tenant: { id: string }) => tenant.id)).toContain(tenantId)

      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(me.statusCode).toBe(200)
      expect(me.json().data.id).toBe(userId)
    } finally {
      await app.stop()
    }
  })

  it('manages workspace members within the selected workspace and tenant', async () => {
    const app = await setup()
    try {
      const server = await http(app)
      const owner = await registerAndLogin(server, 'workspace-owner')
      const outsider = await registerAndLogin(server, 'workspace-outsider')
      const auth = { authorization: `Bearer ${owner.token}` }
      const tenant = await server.inject({
        method: 'POST', url: '/api/tenants', headers: auth,
        payload: { name: 'Workspace tenant', code: 'workspace-tenant' }
      })
      expect(tenant.statusCode).toBe(201)
      const tenantHeaders = { ...auth, 'x-comlino-tenant': tenant.json().data.id }
      const workspace = await server.inject({
        method: 'POST', url: '/api/workspaces', headers: tenantHeaders,
        payload: { name: 'Main', code: 'main' }
      })
      expect(workspace.statusCode).toBe(201)
      const workspaceId = workspace.json().data.id
      const headers = { ...tenantHeaders, 'x-comlino-workspace': workspaceId }
      const url = `/api/workspaces/${workspaceId}/members`
      const memberUrl = `${url}/${owner.userId}`

      expect((await server.inject({ method: 'PUT', url: `${url}/${outsider.userId}`, headers })).statusCode).toBe(404)
      expect((await server.inject({ method: 'GET', url: '/api/workspaces/another/members', headers })).statusCode).toBe(404)
      expect((await server.inject({ method: 'PUT', url: memberUrl, headers })).statusCode).toBe(200)
      expect((await server.inject({ method: 'PUT', url: memberUrl, headers })).statusCode).toBe(200)
      const list = await server.inject({ method: 'GET', url, headers })
      expect(list.statusCode).toBe(200)
      expect(list.json().data.map((entry: { userId: string }) => entry.userId)).toEqual([owner.userId])
      expect((await server.inject({ method: 'DELETE', url: memberUrl, headers })).statusCode).toBe(200)
      expect((await server.inject({ method: 'GET', url, headers })).json().data).toEqual([])
    } finally {
      await app.stop()
    }
  })

  it('serves navigation, settings, dictionaries and IAM management', async () => {
    const app = await setup()
    try {
      const server = await http(app)
      const { token, userId } = await registerAndLogin(server, 'bob')
      const tenant = await server.inject({
        method: 'POST',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Beta', code: 'beta' }
      })
      const tenantId = tenant.json().data.id
      const discovery = await server.inject({
        method: 'GET',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(discovery.statusCode).toBe(200)
      expect(discovery.json().data.map((entry: { id: string }) => entry.id)).toContain(tenantId)
      const headers = { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId }

      const navigation = await server.inject({ method: 'GET', url: '/api/system/navigation', headers })
      expect(navigation.statusCode).toBe(200)
      expect(navigation.json().data.some((node: { code: string }) => node.code === 'console.home')).toBe(true)

      const settings = await server.inject({ method: 'GET', url: '/api/system/settings', headers })
      expect(settings.statusCode).toBe(200)
      expect(settings.json().data.find((item: { key: string }) => item.key === 'console.pagination.pageSize')?.value).toBe(20)

      const dictionaries = await server.inject({ method: 'GET', url: '/api/system/dictionaries', headers })
      expect(dictionaries.statusCode).toBe(200)
      expect(dictionaries.json().data.some((item: { code: string }) => item.code === 'record-status')).toBe(true)

      const roles = await server.inject({ method: 'GET', url: '/api/iam/roles', headers })
      expect(roles.statusCode).toBe(200)
      expect(roles.json().data.some((role: { code: string }) => role.code === 'owner')).toBe(true)

      const users = await server.inject({ method: 'GET', url: '/api/iam/users', headers })
      expect(users.statusCode).toBe(200)
      expect(users.json().data.map((user: { id: string }) => user.id)).toContain(userId)

      const created = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers,
        payload: { code: 'auditor', name: 'Auditor' }
      })
      expect(created.statusCode).toBe(201)
      const roleId = created.json().data.id
      const grants = await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants`,
        headers,
        payload: { grants: [{ resourceKey: 'console.home:read' }] }
      })
      expect(grants.statusCode).toBe(200)
      const listGrants = await server.inject({ method: 'GET', url: `/api/iam/roles/${roleId}/grants`, headers })
      expect(listGrants.json().data).toEqual([
        { id: expect.any(String), resourceKey: 'console.home:read', effect: 'ALLOW' }
      ])
    } finally {
      await app.stop()
    }
  })

  it('isolates tenants and audits operations', async () => {
    const app = await setup()
    try {
      const server = await http(app)
      const alice = await registerAndLogin(server, 'carol')
      const bob = await registerAndLogin(server, 'dave')
      const aliceTenant = (
        await server.inject({
          method: 'POST',
          url: '/api/tenants',
          headers: { authorization: `Bearer ${alice.token}` },
          payload: { name: 'Alice Co', code: 'alice-co' }
        })
      ).json().data.id
      const bobTenant = (
        await server.inject({
          method: 'POST',
          url: '/api/tenants',
          headers: { authorization: `Bearer ${bob.token}` },
          payload: { name: 'Bob Co', code: 'bob-co' }
        })
      ).json().data.id

      const crossTenant = await server.inject({
        method: 'GET',
        url: `/api/tenants/${aliceTenant}`,
        headers: { authorization: `Bearer ${bob.token}`, 'x-comlino-tenant': bobTenant }
      })
      expect([403, 404]).toContain(crossTenant.statusCode)

      const crossMembers = await server.inject({
        method: 'GET',
        url: `/api/tenants/${aliceTenant}/members`,
        headers: { authorization: `Bearer ${bob.token}`, 'x-comlino-tenant': bobTenant }
      })
      expect(crossMembers.statusCode).toBe(404)

      const crossAudit = await server.inject({
        method: 'GET',
        url: `/api/audit/operations?tenantId=${aliceTenant}`,
        headers: { authorization: `Bearer ${bob.token}`, 'x-comlino-tenant': bobTenant }
      })
      expect(crossAudit.statusCode).toBe(404)

      const audit = app.ctx.get('audit') as {
        record(input: Record<string, unknown>): Promise<void>
        listOperations(filter: Record<string, unknown>): Promise<{ total: number }>
      }
      await audit.record({
        eventId: 'evt-1',
        actorId: alice.userId,
        action: 'TEST',
        resource: 'console.test',
        scopeKey: `tenant:${aliceTenant}`,
        tenantId: aliceTenant,
        code: 'OK',
        success: true
      })
      await audit.record({
        eventId: 'evt-1',
        actorId: alice.userId,
        action: 'TEST',
        resource: 'console.test',
        scopeKey: `tenant:${aliceTenant}`,
        tenantId: aliceTenant,
        code: 'OK',
        success: true
      })
      const operations = await audit.listOperations({ tenantId: aliceTenant, action: 'TEST' })
      expect(operations.total).toBe(1)
    } finally {
      await app.stop()
    }
  })

})
