import { portalContributionSource, createPortalComponents } from '@comlino/portal'
import { portalRealmEntities } from '@comlino/portal'
import { createServer } from 'node:net'
import { describe, expect, it } from 'vitest'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { apiComponent, httpComponent } from '@comlino/service'
import { consoleEntities } from '@comlino/console'

/**
 * The cookie scope flow over a **real socket**.
 *
 * `server.inject()` bypasses the network stack, so it cannot prove the one thing a
 * browser depends on: that several cookies are emitted as several `set-cookie`
 * headers. Folding them into one comma-separated value is illegal (RFC 6265) and a
 * browser keeps only one mangled cookie — which once broke login by dropping the
 * CSRF cookie. Fetching a live listener is the only way to assert the real header
 * list, so this test opens a port.
 */

const KEY = Buffer.alloc(32, 9).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 10).toString('base64')

/** Ask the OS for a free port. */
async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      const chosen = typeof address === 'object' && address !== null ? address.port : 0
      probe.close(() => resolve(chosen))
    })
  })
}

function config(port: number): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'e2e', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    server: {
      host: '127.0.0.1',
      port,
      // Same-origin calls only; CORS is irrelevant to what this test asserts.
      cors: { enabled: false, origins: [], credentials: false }
    },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      // Enabled on purpose: the browser flow must also echo the CSRF header.
      csrf: true,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  }
  return new ConfigService(value, process.cwd())
}

async function start(): Promise<{ app: ComlinoApplication; base: string }> {
  const port = await freePort()
  const app = new ComlinoApplication({
    applicationId: 'e2e',
    realm: 'portal',
    target: 'portal',
    config: config(port),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: 'e2e', }),
      apiComponent(),
      httpComponent({
        listen: true,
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
      security: { staticKey: { keyId: 'e2e', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal', portalRealmEntities) }
    }
  })
  await app.start()
  return { app, base: `http://127.0.0.1:${port}` }
}

describe('cookie scope over a real listener', () => {
  it('sets separate cookies and authorizes from the cookie alone', async () => {
    const { app, base } = await start()
    /** Minimal cookie jar: the browser behavior this test models. */
    const jar = new Map<string, string>()
    const store = (response: Response): void => {
      for (const entry of response.headers.getSetCookie()) {
        const [pair] = entry.split(';')
        const index = pair!.indexOf('=')
        jar.set(pair!.slice(0, index), pair!.slice(index + 1))
      }
    }
    const cookie = (): string => [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ')
    const call = (path: string, init: RequestInit = {}): Promise<Response> =>
      fetch(`${base}${path}`, {
        ...init,
        headers: { accept: 'application/json', ...(init.headers as Record<string, string>), cookie: cookie() }
      })

    try {
      await call('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'e2euser', password: 'correct horse battery', displayName: 'E2E' })
      })
      const login = await call('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'e2euser', password: 'correct horse battery' })
      })
      const loginCookies = login.headers.getSetCookie()
      // The assertion `inject` cannot make: one header per cookie, never a single
      // comma-folded value.
      expect(loginCookies.length).toBeGreaterThanOrEqual(2)
      expect(loginCookies.some((entry) => /^comlino_session=[^;]*; Path=\/; Max-Age=\d+; HttpOnly/.test(entry))).toBe(true)
      expect(loginCookies.join(';')).not.toMatch(/comlino_csrf=[^;]*; HttpOnly/)
      // Any selection left by a previous user on this browser is cleared, so the
      // new session never starts in someone else's tenant.
      for (const name of ['comlino_tenant', 'comlino_workspace', 'comlino_project']) {
        expect(loginCookies.some((entry) => entry.startsWith(`${name}=;`) && /Max-Age=0/.test(entry))).toBe(true)
      }
      store(login)

      const csrf = jar.get('comlino_csrf')!
      const created = await call('/api/tenants', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-comlino-csrf': csrf },
        body: JSON.stringify({ name: 'E2E Co', code: 'e2e-co' })
      })
      expect(created.status).toBe(201)
      const tenantId = (await created.json()).data.id as string

      const switched = await call('/api/auth/scope', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-comlino-csrf': csrf },
        body: JSON.stringify({ tenantId })
      })
      expect(switched.status).toBe(200)
      const scopeCookies = switched.headers.getSetCookie()
      // tenant set, workspace and project expired: switching back to tenant must
      // not leave a stale child id in the browser.
      expect(scopeCookies).toHaveLength(3)
      expect(scopeCookies.filter((entry) => /Max-Age=0/.test(entry))).toHaveLength(2)
      store(switched)
      expect(jar.get('comlino_tenant')).toBe(tenantId)

      // No scope header at all: the cookie is the only selector.
      const me = await call('/api/auth/me')
      const body = await me.json()
      expect(body.data.scope).toEqual({ type: 'tenant', tenantId })
      expect(body.data.permissions.length).toBeGreaterThan(0)

      // A hand-edited cookie cannot override the server-side session scope.
      const forged = await fetch(`${base}/api/auth/me`, {
        headers: {
          accept: 'application/json',
          cookie: `comlino_session=${jar.get('comlino_session')}; comlino_tenant=tnt_forged`
        }
      })
      const forgedBody = await forged.json()
      expect(forgedBody.data.scope).toEqual({ type: 'tenant', tenantId })
      expect(forgedBody.data.permissions.length).toBeGreaterThan(0)

      // Scope cookies are only a mirror: the session row alone selects the tenant.
      const sessionOnly = await fetch(`${base}/api/auth/me`, {
        headers: {
          accept: 'application/json',
          cookie: `comlino_session=${jar.get('comlino_session')}`
        }
      })
      const sessionOnlyBody = await sessionOnly.json()
      expect(sessionOnlyBody.data.scope).toEqual({ type: 'tenant', tenantId })
      // A missing/stale scope cookie is corrected from the session row.
      expect(
        sessionOnly.headers.getSetCookie().some((entry) => entry.startsWith(`comlino_tenant=${tenantId}`))
      ).toBe(true)

      // CSRF still guards cookie-authenticated writes.
      const noCsrf = await call('/api/auth/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword: 'correct horse battery', newPassword: 'another horse battery' })
      })
      expect(noCsrf.status).toBe(403)
    } finally {
      await app.stop()
    }
  })
})
