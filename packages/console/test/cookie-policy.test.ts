import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities } from '@comlino/console'
import { serializeCookie } from '@comlino/service/context'

/**
 * Cookie attributes must follow `security.cookie`.
 *
 * They used to be hard-coded as `SameSite=Lax` without `Secure` in every endpoint,
 * so a production deployment that requires `Secure` and `SameSite=Strict` still
 * handed the session over a plaintext-capable cookie. These tests pin the policy
 * plumbing end to end, plus the serializer's own guard rails.
 */

const KEY = Buffer.alloc(32, 13).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 14).toString('base64')

type CookieConfig = {
  secure: boolean
  httpOnly: true
  sameSite: 'lax' | 'strict' | 'none'
  names?: {
    session?: string
    csrf?: string
    tenant?: string
    workspace?: string
    project?: string
  }
}

function config(cookie: CookieConfig, csrf = false): ConfigService {
  const value = {
    schemaVersion: '1.0',
    application: { id: 'cookie-app', realm: 'portal', profile: 'dev', defaultLocale: 'en-US', timezone: 'UTC' },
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
      cookie,
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  } as ApplicationConfig
  return new ConfigService(value, process.cwd())
}

async function setup(cookie: CookieConfig, csrf = false): Promise<HttpServer> {
  const app = new ComlinoApplication({
    applicationId: 'cookie-app',
    realm: 'portal',
    target: 'portal',
    config: config(cookie, csrf),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: 'cookie-app', }),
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
      security: { staticKey: { keyId: 'cookie', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return app.ctx.get('http') as HttpServer
}

async function loginCookies(server: HttpServer): Promise<string[]> {
  await server.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username: 'cookieuser', password: 'correct horse battery', displayName: 'C' }
  })
  const login = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username: 'cookieuser', password: 'correct horse battery' }
  })
  expect(login.statusCode).toBe(200)
  const raw = login.headers['set-cookie']
  return Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]
}

describe('cookie policy from security.cookie', () => {
  it('applies Secure and SameSite to every cookie a login sets', async () => {
    const server = await setup({ secure: true, httpOnly: true, sameSite: 'strict' })
    try {
      const cookies = await loginCookies(server)
      expect(cookies.length).toBeGreaterThanOrEqual(2)
      for (const entry of cookies) {
        expect(entry).toContain('Secure')
        expect(entry).toContain('SameSite=Strict')
      }
      // The session cookie is the one that must never be script-readable.
      const session = cookies.find((entry) => entry.startsWith('comlino_session='))
      expect(session).toContain('HttpOnly')
      const csrf = cookies.find((entry) => entry.startsWith('comlino_csrf='))
      expect(csrf).not.toContain('HttpOnly')
    } finally {
      await server.close()
    }
  })

  it('clears with the same policy it set', async () => {
    const server = await setup({ secure: true, httpOnly: true, sameSite: 'strict' })
    try {
      await loginCookies(server)
      const logout = await server.inject({ method: 'POST', url: '/api/auth/logout' })
      const raw = logout.headers['set-cookie']
      const cookies = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]
      // A clearing cookie that drops `Secure`/`SameSite` does not match the stored
      // one, and the browser keeps the value.
      for (const entry of cookies) {
        expect(entry).toMatch(/Max-Age=0/)
        expect(entry).toContain('Secure')
        expect(entry).toContain('SameSite=Strict')
      }
      // Session, CSRF and the three scope cookies.
      expect(cookies).toHaveLength(5)
    } finally {
      await server.close()
    }
  })

  it('rejects SameSite=None without Secure at serialization time', () => {
    // Browsers silently drop such a cookie; failing loudly beats an invisible bug.
    expect(() => serializeCookie('x', 'v', { sameSite: 'none' })).toThrow(/SameSite=None without Secure/)
    expect(serializeCookie('x', 'v', { sameSite: 'none', secure: true })).toContain('SameSite=None')
  })

  it('percent-encodes values so a token cannot inject attributes', () => {
    const value = serializeCookie('x', 'a; Path=/evil; Secure', {})
    expect(value).toBe('x=a%3B%20Path%3D%2Fevil%3B%20Secure; Path=/; SameSite=Lax')
  })

  it('honors configured cookie names for login, CSRF, logout and runtime config', async () => {
    const names = {
      session: 'admin_session',
      csrf: 'admin_csrf',
      tenant: 'admin_tenant',
      workspace: 'admin_workspace',
      project: 'admin_project'
    }
    const server = await setup({ secure: true, httpOnly: true, sameSite: 'strict', names }, true)
    try {
      const runtime = await server.inject({ method: 'GET', url: '/api/runtime-config' })
      expect(runtime.statusCode).toBe(200)
      expect(runtime.json()).toEqual({ cookieNames: names })

      await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'named-user', password: 'correct horse battery', displayName: 'N' }
      })
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'named-user', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const raw = login.headers['set-cookie']
      const cookies = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]
      const valueOf = (name: string) => {
        const entry = cookies.find((cookie) => cookie.startsWith(`${name}=`))
        return entry?.slice(name.length + 1).split(';')[0]
      }
      expect(valueOf(names.session)).toBeTruthy()
      const csrf = valueOf(names.csrf)
      expect(csrf).toBeTruthy()
      for (const name of [names.session, names.csrf, names.tenant, names.workspace, names.project]) {
        expect(cookies.some((cookie) => cookie.startsWith(`${name}=`))).toBe(true)
      }
      expect(cookies.join(';')).not.toMatch(/comlino_(session|csrf|tenant|workspace|project)=/)

      // Default-named cookie must not authenticate once a custom name is configured.
      const legacy = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: `comlino_session=${valueOf(names.session)}` }
      })
      expect(legacy.statusCode).toBe(401)

      // Logout verifies custom-name CSRF and clears the configured names rather
      // than the historical defaults.
      const logout = await server.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: {
          cookie: `${names.session}=${valueOf(names.session)}`,
          'x-comlino-csrf': csrf!
        }
      })
      expect(logout.statusCode).toBe(200)
      const clearedRaw = logout.headers['set-cookie']
      const cleared = (Array.isArray(clearedRaw) ? clearedRaw : clearedRaw === undefined ? [] : [clearedRaw]).join(';')
      for (const name of [names.session, names.csrf, names.tenant, names.workspace, names.project]) {
        expect(cleared).toContain(`${name}=;`)
      }
      expect(cleared).not.toMatch(/comlino_(session|csrf|tenant|workspace|project)=/)

      // CSRF double-submit uses the configured cookie name and custom session cookie.
      const relogin = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'named-user', password: 'correct horse battery' }
      })
      expect(relogin.statusCode).toBe(200)
      const reloginRaw = relogin.headers['set-cookie']
      const reloginCookies = Array.isArray(reloginRaw) ? reloginRaw : reloginRaw === undefined ? [] : [reloginRaw]
      const reloginValue = (name: string) => {
        const entry = reloginCookies.find((cookie) => cookie.startsWith(`${name}=`))
        return entry?.slice(name.length + 1).split(';')[0]
      }
      const blocked = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { cookie: `${names.session}=${reloginValue(names.session)}` },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(blocked.statusCode).toBe(403)
      const accepted = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: {
          cookie: `${names.session}=${reloginValue(names.session)}`,
          'x-comlino-csrf': reloginValue(names.csrf)!
        },
        payload: { currentPassword: 'correct horse battery', newPassword: 'another horse battery' }
      })
      expect(accepted.statusCode).toBe(200)
    } finally {
      await server.close()
    }
  })
})
