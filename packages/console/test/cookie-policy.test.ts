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

function config(cookie: { secure: boolean; httpOnly: true; sameSite: 'lax' | 'strict' | 'none' }): ConfigService {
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
      csrf: false,
      cookie,
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  } as ApplicationConfig
  return new ConfigService(value, process.cwd())
}

async function setup(cookie: { secure: boolean; httpOnly: true; sameSite: 'lax' | 'strict' | 'none' }): Promise<HttpServer> {
  const app = new ComlinoApplication({
    applicationId: 'cookie-app',
    realm: 'portal',
    target: 'portal',
    config: config(cookie),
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
})
