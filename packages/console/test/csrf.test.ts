import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { describe, expect, it } from 'vitest'
import type { DatabaseService } from '@comlino/core/database'
import type { SecurityService } from '@comlino/core/security'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities, IdentityService } from '@comlino/console'

const KEY = Buffer.alloc(32, 11).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 12).toString('base64')

function config(csrf: boolean): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'csrf-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      csrf,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  }
  return new ConfigService(value, process.cwd())
}

async function start(csrf: boolean): Promise<{ app: ComlinoApplication; server: HttpServer }> {
  const app = new ComlinoApplication({
    applicationId: 'csrf-app',
    realm: 'portal',
    target: 'portal',
    config: config(csrf),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: 'csrf-app', }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: ['portalEndpoints','identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
        authorizationService: 'iam',
        authService: 'identity',
        auditService: 'audit'
      })
    ],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return { app, server: app.ctx.get('http') as HttpServer }
}

/** Pull one cookie value out of a `set-cookie` header list. */
function cookie(name: string, header: string | string[] | undefined): string | undefined {
  const values = Array.isArray(header) ? header : header === undefined ? [] : [header]
  for (const value of values) {
    for (const part of value.split(/,(?=\s*[a-zA-Z0-9_-]+=)/)) {
      const trimmed = part.trim()
      if (trimmed.startsWith(`${name}=`)) return trimmed.slice(name.length + 1).split(';')[0]
    }
  }
  return undefined
}

describe('CSRF protection for cookie-authenticated writes', () => {
  it('rejects a cookie-authenticated write without the CSRF header', async () => {
    const { app, server } = await start(true)
    try {
      await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'csrf-user', password: 'correct horse battery' }
      })
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'csrf-user', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const session = cookie('comlino_session', login.headers['set-cookie'])
      const csrfToken = cookie('comlino_csrf', login.headers['set-cookie'])
      expect(session).toBeTruthy()
      // One `set-cookie` entry per cookie: folding them into one comma-separated
      // value is not legal and a browser would keep one only. Login also clears
      // any inherited scope cookies, so the count is not exactly two.
      const setCookie = login.headers['set-cookie']
      const entries = Array.isArray(setCookie) ? setCookie : [setCookie]
      expect(entries.length).toBeGreaterThanOrEqual(2)
      expect(entries.filter((entry) => /^comlino_session=/.test(entry!))).toHaveLength(1)
      expect(entries.filter((entry) => /^comlino_csrf=/.test(entry!))).toHaveLength(1)
      // The CSRF cookie must be readable by page scripts, the session must not.
      expect(setCookie).toEqual(expect.arrayContaining([expect.stringContaining('comlino_csrf=')]))
      expect(String(setCookie)).not.toMatch(/comlino_csrf=[^;]*; HttpOnly/)
      expect(String(setCookie)).toMatch(/comlino_session=[^;]*; Path=\/; Max-Age=\d+; HttpOnly/)

      const sessionCookie = `comlino_session=${session}`

      // Cookie only, no CSRF header: refused. This is the cross-site attack shape.
      const forged = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { cookie: sessionCookie },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(forged.statusCode).toBe(403)

      // Cookie + mismatched header: still refused.
      const wrong = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { cookie: sessionCookie, 'x-comlino-csrf': 'not-the-token' },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(wrong.statusCode).toBe(403)

      // Cookie + the real token: allowed.
      const accepted = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { cookie: sessionCookie, 'x-comlino-csrf': csrfToken! },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(accepted.statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('exempts bearer-token requests, which a cross-site page cannot attach', async () => {    const { app, server } = await start(true)
    try {
      await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'bearer-user', password: 'correct horse battery' }
      })
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'bearer-user', password: 'correct horse battery' }
      })
      const token = login.json().data.token as string
      // No CSRF header at all; a bearer credential is not ambient, so this is fine.
      const accepted = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { authorization: `Bearer ${token}` },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(accepted.statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('lets a stale session clear its cookies, and protects a live one', async () => {
    const { app, server } = await start(true)
    try {
      await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'logout-user', password: 'correct horse battery' }
      })
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'logout-user', password: 'correct horse battery' }
      })
      const session = cookie('comlino_session', login.headers['set-cookie'])
      const csrfToken = cookie('comlino_csrf', login.headers['set-cookie'])

      // A live session is still CSRF-protected on logout.
      const blocked = await server.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie: `comlino_session=${session}` }
      })
      expect(blocked.statusCode).toBe(403)

      // With the token it succeeds and clears both cookies.
      const loggedOut = await server.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie: `comlino_session=${session}`, 'x-comlino-csrf': csrfToken! }
      })
      expect(loggedOut.statusCode).toBe(200)
      const cleared = String(loggedOut.headers['set-cookie'])
      expect(cleared).toContain('comlino_session=;')
      expect(cleared).toContain('comlino_csrf=;')
      expect(cleared).toContain('Max-Age=0')

      // A stale/unknown cookie must still be clearable: no live session means
      // there is no authority to protect, so logout is idempotent.
      const stale = await server.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie: 'comlino_session=already-gone' }
      })
      expect(stale.statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('refuses to start when CSRF is enabled but no verifier can be resolved', async () => {
    // A deployment that asks for CSRF must not silently run without it.
    const app = new ComlinoApplication({
      applicationId: 'csrf-app',
      realm: 'portal',
      target: 'portal',
      config: config(true),
      sources: [portalContributionSource()],
      components: [
        apiComponent(),
        httpComponent({
          listen: false,
          authProvider: { authenticate: async () => undefined },
          authorizationPort: { authorize: async () => { throw new Error('deny') } },
          csrfPort: 'missing-service'
        })
      ],
      core: {
        security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
        database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
      }
    })
    await expect(app.start()).rejects.toThrow(/verifyCsrf/)
    await app.stop().catch(() => undefined)
  })
})

describe('session application scope', () => {
  it('rejects another application’s session and leaves it active on logout', async () => {
    const { app } = await start(true)
    try {
      const identity = app.ctx.get('identity') as IdentityService
      const db = app.ctx.get('database') as DatabaseService
      const { passwords, tokens } = app.ctx.get('security') as SecurityService
      const foreignIdentity = new IdentityService({
        applicationId: 'another-app',
        realm: 'portal',
        entities: portalRealmEntities.identity,
        passwords,
        tokens
      }, db)
      await foreignIdentity.register({ username: 'shared-db-user', password: 'correct horse battery' })
      const { token } = await foreignIdentity.login({ username: 'shared-db-user', password: 'correct horse battery' })
      const request = {
        headers: { cookie: `comlino_session=${token}` },
        applicationId: 'another-app',
        realm: 'portal',
        requestId: 'test',
        traceId: 'test'
      }
      const principal = await foreignIdentity.authProvider.authenticate(request)
      expect(principal).toBeDefined()
      expect(await identity.authProvider.authenticate({ ...request, applicationId: 'csrf-app' })).toBeUndefined()
      expect(await identity.authProvider.revalidate!(principal!)).toBe(false)
      expect(await identity.verifyCsrf(request.headers)).toBe(true)
      await identity.logout(token)
      expect(await foreignIdentity.authProvider.authenticate(request)).toEqual(principal)
    } finally {
      await app.stop()
    }
  })
})
