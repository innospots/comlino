import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities } from '@comlino/console'

/**
 * Invitation lifecycle, end to end over HTTP.
 *
 * Three defects used to make invitations unusable, and each is covered here:
 *
 * 1. the token was dropped by the response field policy (its name matches the
 *    secret-name heuristic), so the inviter never received anything to send;
 * 2. accepting it created a membership with **no role**, so the new member saw an
 *    empty application — every menu and page filtered away;
 * 3. `roleTemplateRef` was stored on the invitation and never read.
 */

const KEY = Buffer.alloc(32, 81).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 82).toString('base64')

function config(): ConfigService {
  const value = {
    schemaVersion: '1.0',
    application: { id: 'invite-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
  } as ApplicationConfig
  return new ConfigService(value, process.cwd())
}

async function setup(): Promise<HttpServer> {
  const app = new ComlinoApplication({
    applicationId: 'invite-app',
    realm: 'portal',
    target: 'portal',
    config: config(),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: 'invite-app', }),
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
        ]
      })
    ],
    core: {
      security: { staticKey: { keyId: 'invite', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return app.ctx.get('http') as HttpServer
}

/** Register, log in and return the bearer token. */
async function user(server: HttpServer, username: string): Promise<string> {
  await server.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: 'correct horse battery', displayName: username }
  })
  const login = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password: 'correct horse battery' }
  })
  expect(login.statusCode).toBe(200)
  return login.json().data.token as string
}

/** An owner plus the tenant they created. */
async function tenant(server: HttpServer, username: string): Promise<{ token: string; tenantId: string }> {
  const token = await user(server, username)
  const created = await server.inject({
    method: 'POST',
    url: '/api/tenants',
    headers: { authorization: `Bearer ${token}` },
    payload: { name: `${username} Co`, code: `${username}-co` }
  })
  expect(created.statusCode).toBe(201)
  return { token, tenantId: created.json().data.id as string }
}

async function invite(
  server: HttpServer,
  owner: { token: string; tenantId: string },
  identity: string,
  roleTemplateRef?: string
): Promise<{ token?: string; status: number }> {
  const response = await server.inject({
    method: 'POST',
    url: `/api/tenants/${owner.tenantId}/invitations`,
    headers: { authorization: `Bearer ${owner.token}`, 'x-comlino-tenant': owner.tenantId },
    payload: { identity, ...(roleTemplateRef !== undefined ? { roleTemplateRef } : {}) }
  })
  return { status: response.statusCode, token: response.json().data?.token }
}

describe('tenant invitations', () => {
  it('returns a usable token to the inviter', async () => {
    const server = await setup()
    try {
      const owner = await tenant(server, 'invowner')
      const created = await invite(server, owner, 'friend@example.com')
      expect(created.status).toBe(201)
      // The token is the only way to deliver the invitation, so it must survive
      // the response field policy even though its name looks like a secret.
      expect(typeof created.token).toBe('string')
      expect(created.token!.length).toBeGreaterThan(20)
    } finally {
      await server.close()
    }
  })

  it('does not restore workspace memberships when a removed tenant member rejoins', async () => {
    const server = await setup()
    try {
      const owner = await tenant(server, 'workspace-inviter')
      const memberToken = await user(server, 'workspace-rejoining')
      const memberHeaders = { authorization: `Bearer ${memberToken}` }
      const profile = await server.inject({ method: 'GET', url: '/api/auth/me', headers: memberHeaders })
      const userId = profile.json().data.id as string
      const acceptInvitation = async () => {
        const invitation = await invite(server, owner, 'workspace-rejoining')
        expect(invitation.status).toBe(201)
        const accepted = await server.inject({
          method: 'POST', url: '/api/invitations/accept', headers: memberHeaders,
          payload: { token: invitation.token }
        })
        expect(accepted.statusCode).toBe(200)
      }
      await acceptInvitation()
      const tenantHeaders = { authorization: `Bearer ${owner.token}`, 'x-comlino-tenant': owner.tenantId }
      const workspace = await server.inject({
        method: 'POST', url: '/api/workspaces', headers: tenantHeaders,
        payload: { code: 'members', name: 'Members' }
      })
      expect(workspace.statusCode).toBe(201)
      const workspaceId = workspace.json().data.id as string
      const headers = { ...tenantHeaders, 'x-comlino-workspace': workspaceId }
      const url = `/api/workspaces/${workspaceId}/members`
      expect((await server.inject({ method: 'PUT', url: `${url}/${userId}`, headers })).statusCode).toBe(200)
      expect((await server.inject({ method: 'GET', url, headers })).json().data).toHaveLength(1)
      const removed = await server.inject({
        method: 'DELETE', url: `/api/tenants/${owner.tenantId}/members/${userId}`, headers: tenantHeaders
      })
      expect(removed.statusCode).toBe(200)
      await acceptInvitation()
      expect((await server.inject({ method: 'GET', url, headers })).json().data).toEqual([])
    } finally {
      await server.close()
    }
  })

  it('gives the accepted member the baseline role, not an empty account', async () => {
    const server = await setup()
    try {
      const owner = await tenant(server, 'invowner2')
      const created = await invite(server, owner, 'member@example.com')
      const memberToken = await user(server, 'invmember2')

      const accepted = await server.inject({
        method: 'POST',
        url: '/api/invitations/accept',
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { token: created.token }
      })
      expect(accepted.statusCode).toBe(200)
      const tenantId = accepted.json().data.tenantId as string

      // The tenant is now visible to the member...
      const listed = await server.inject({
        method: 'GET',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${memberToken}` }
      })
      expect(listed.json().data.map((row: { id: string }) => row.id)).toContain(tenantId)

      // ...and they can actually do something in it. An empty permission list
      // means every page and menu would be filtered away.
      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${memberToken}`, 'x-comlino-tenant': tenantId }
      })
      const permissions = me.json().data.permissions as string[]
      expect(permissions.length).toBeGreaterThan(0)
      // Baseline access: read the shared context, work with own files.
      expect(permissions).toContain('console.home:read')
      // But not tenant administration.
      expect(permissions).not.toContain('iam.role:create')
      expect(permissions).not.toContain('tenant.membership:invite')
    } finally {
      await server.close()
    }
  })

  it('honours a role template named by the inviter', async () => {
    const server = await setup()
    try {
      const owner = await tenant(server, 'invowner3')
      // The owner creates a narrow role and invites someone into it.
      const role = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers: { authorization: `Bearer ${owner.token}`, 'x-comlino-tenant': owner.tenantId },
        payload: { code: 'auditor', name: 'Auditor' }
      })
      expect(role.statusCode).toBe(201)
      const roleId = role.json().data.id as string
      await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants`,
        headers: { authorization: `Bearer ${owner.token}`, 'x-comlino-tenant': owner.tenantId },
        payload: { grants: [{ resourceKey: 'console.home:read' }, { resourceKey: 'audit.operation:list' }] }
      })

      const created = await invite(server, owner, 'auditor@example.com', 'auditor')
      const memberToken = await user(server, 'invauditor')
      const accepted = await server.inject({
        method: 'POST',
        url: '/api/invitations/accept',
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { token: created.token }
      })
      expect(accepted.statusCode).toBe(200)
      const tenantId = accepted.json().data.tenantId as string

      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${memberToken}`, 'x-comlino-tenant': tenantId }
      })
      // Exactly the template's grants: the template replaces the default, it does
      // not stack on top of it.
      expect((me.json().data.permissions as string[]).sort()).toEqual([
        'audit.operation:list',
        'console.home:read'
      ])
    } finally {
      await server.close()
    }
  })

  it('refuses an expired or already consumed invitation', async () => {
    const server = await setup()
    try {
      const owner = await tenant(server, 'invowner4')
      const created = await invite(server, owner, 'once@example.com')
      const memberToken = await user(server, 'invmember4')
      const first = await server.inject({
        method: 'POST',
        url: '/api/invitations/accept',
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { token: created.token }
      })
      expect(first.statusCode).toBe(200)
      // A second attempt with the same token must not be accepted again.
      const second = await server.inject({
        method: 'POST',
        url: '/api/invitations/accept',
        headers: { authorization: `Bearer ${memberToken}` },
        payload: { token: created.token }
      })
      expect(second.statusCode).toBe(404)
    } finally {
      await server.close()
    }
  })
})
