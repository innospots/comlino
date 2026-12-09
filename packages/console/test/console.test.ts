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
  consoleContributionSource,
  consoleEntities,
  createConsoleComponents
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
    sources: [consoleContributionSource('portal')],
    components: [
      ...createConsoleComponents({ applicationId: 'test-app', realm: 'portal' }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: [
          'identity',
          'iam',
          'tenants',
          'resources',
          'navigation',
          'dictionaries',
          'settings',
          'organizations',
          'workspaces',
          'projects',
          'audit',
          'files'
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
        entities: consoleEntities('portal')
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
      const operations = await audit.listOperations({ tenantId: aliceTenant })
      expect(operations.total).toBe(1)
    } finally {
      await app.stop()
    }
  })

  it('stores files with authorization, tenant scope and cleanup', async () => {
    const app = await setup()
    try {
      const server = await http(app)
      const { token } = await registerAndLogin(server, 'erin')
      const tenantId = (
        await server.inject({
          method: 'POST',
          url: '/api/tenants',
          headers: { authorization: `Bearer ${token}` },
          payload: { name: 'Erin Co', code: 'erin-co' }
        })
      ).json().data.id

      const context = {
        applicationId: 'test-app',
        realm: 'portal' as const,
        requestId: randomUUID(),
        traceId: randomUUID(),
        principal: { id: 'f-user', kind: 'user' as const },
        scope: { type: 'tenant' as const, tenantId },
        locale: 'en-US',
        timezone: 'UTC'
      }
      const authz = issueAuthorizationContext({ context, resource: 'cm.file:upload', policyVersion: '1' })
      const files = app.ctx.get('files') as {
        upload(authz: AuthorizationContext, source: Buffer, meta: { name: string }): Promise<{ id: string; size: number }>
        download(authz: AuthorizationContext, id: string): Promise<{ stream: NodeJS.ReadableStream; file: { name: string } }>
        delete(authz: AuthorizationContext, id: string): Promise<void>
      }
      const uploaded = await files.upload(authz, Buffer.from('hello file'), { name: 'hello.txt' })
      expect(uploaded.size).toBe(10)
      const settings = app.ctx.get('settings') as {
        set(input: { key: string; scopeKey: 'app'; value: unknown; actor: AuthorizationContext }): Promise<void>
      }
      // The security floor is an application-wide value, so the writer must be a
      // system-scope caller (tenant actors are refused by the settings service).
      await settings.set({
        key: 'console.file.maxBytes',
        scopeKey: 'app',
        value: 1024,
        actor: issueAuthorizationContext({
          context: { ...context, scope: { type: 'system' } },
          resource: 'system.setting:update',
          policyVersion: '1'
        })
      })
      const tooLarge = await files.upload(authz, Buffer.alloc(2048), { name: 'big.bin' }).catch((error) => error)
      expect(String(tooLarge)).toMatch(/FILE_TOO_LARGE|file/i)
      const downloadAuthz = issueAuthorizationContext({ context, resource: 'cm.file:download', policyVersion: '1' })
      const download = await files.download(downloadAuthz, uploaded.id)
      const chunks: Buffer[] = []
      for await (const chunk of download.stream) chunks.push(chunk as Buffer)
      expect(Buffer.concat(chunks).toString()).toBe('hello file')
      const deleteAuthz = issueAuthorizationContext({ context, resource: 'cm.file:delete', policyVersion: '1' })
      await files.delete(deleteAuthz, uploaded.id)
      const missing = await files.download(downloadAuthz, uploaded.id).catch((error) => error)
      expect(String(missing)).toMatch(/NOT_FOUND|not found/i)
    } finally {
      await app.stop()
    }
  })
})
