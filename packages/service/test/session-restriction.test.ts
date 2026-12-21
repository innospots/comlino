import { Context } from 'cordis'
import { describe, expect, it } from 'vitest'
import { SESSION_RESTRICTIONS } from '@comlino/base'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { I18nService, defaultMessages } from '@comlino/core/i18n'
import { LoggingService } from '@comlino/core/logging'
import { ReadinessService } from '@comlino/core/runtime'
import {
  ApiRegistry,
  HttpServer,
  type AuthProvider,
  type AuthenticatedIdentity,
  type AuthorizationPort
} from '@comlino/service'

function config(): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'restriction-app', realm: 'admin', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
  const ctx = new Context()
  const logging = new LoggingService(ctx, { memory: true, level: 'error' })
  const i18n = new I18nService(ctx, { defaultLocale: 'en-US', supportedLocales: ['en-US', 'zh-CN'] })
  i18n.addMessages('en-US', defaultMessages['en-US']!, 'framework')
  i18n.addMessages('zh-CN', defaultMessages['zh-CN']!, 'framework')
  const readiness = new ReadinessService(ctx)
  readiness.add({ id: 'test', critical: true, check: () => true })

  const authProvider: AuthProvider = {
    async authenticate() {
      return undefined
    },
    async authenticateIdentity(request): Promise<AuthenticatedIdentity | undefined> {
      const header = request.headers.authorization
      const value = Array.isArray(header) ? header[0] : header
      if (value === 'Bearer restricted') {
        return {
          principal: { id: 'u1', kind: 'user', realm: 'admin' },
          session: {
            id: 's1',
            dataScope: { level: 'none', version: 0 },
            restrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED]
          }
        }
      }
      if (value === 'Bearer normal') {
        return {
          principal: { id: 'u2', kind: 'user', realm: 'admin' },
          session: { id: 's2', dataScope: { level: 'none', version: 0 } }
        }
      }
      return undefined
    }
  }
  const authorizationPort: AuthorizationPort = {
    async authorize() {
      throw new Error('authorization should not run for this test')
    }
  }
  const api = new ApiRegistry()
  const calls: string[] = []
  const server = new HttpServer({
    applicationId: 'restriction-app',
    realm: 'admin',
    config: config(),
    api,
    logging,
    i18n,
    readiness,
    authProvider,
    authorizationPort,
    listen: false
  })
  return { api, server, calls }
}

describe('session restriction gate', () => {
  it('rejects restricted sessions on routes without explicit opt-in before the handler', async () => {
    const { api, server, calls } = await setup()
    api.register({
      id: 'test.public.closed',
      method: 'GET',
      path: '/api/test/public-closed',
      access: { type: 'public' },
      handler: () => {
        calls.push('public-closed')
        return 'ok'
      }
    })
    api.register({
      id: 'test.private.closed',
      method: 'GET',
      path: '/api/test/private-closed',
      access: { type: 'authenticated' },
      handler: () => {
        calls.push('private-closed')
        return 'ok'
      }
    })
    for (const url of ['/api/test/public-closed', '/api/test/private-closed']) {
      const denied = await server.inject({
        method: 'GET',
        url,
        headers: { authorization: 'Bearer restricted' }
      })
      expect(denied.statusCode).toBe(403)
      expect(denied.json()).toMatchObject({ success: false, code: 'AUTH.PASSWORD_CHANGE_REQUIRED' })
    }
    expect(calls).toEqual([])
    const allowed = await server.inject({
      method: 'GET',
      url: '/api/test/private-closed',
      headers: { authorization: 'Bearer normal' }
    })
    expect(allowed.statusCode).toBe(200)
    expect(calls).toEqual(['private-closed'])
    await server.close()
  })

  it('passes the active restriction to opted-in routes only', async () => {
    const { api, server, calls } = await setup()
    api.register({
      id: 'test.public.allowed',
      method: 'GET',
      path: '/api/test/public-allowed',
      access: { type: 'public' },
      allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
      handler: () => {
        calls.push('public-allowed')
        return 'ok'
      }
    })
    api.register({
      id: 'test.private.allowed',
      method: 'GET',
      path: '/api/test/private-allowed',
      access: { type: 'authenticated' },
      allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
      handler: (request) => ({
        restrictions: request.context.sessionRestrictions ?? []
      })
    })
    expect(
      (
        await server.inject({
          method: 'GET',
          url: '/api/test/public-allowed',
          headers: { authorization: 'Bearer restricted' }
        })
      ).statusCode
    ).toBe(200)
    const allowed = await server.inject({
      method: 'GET',
      url: '/api/test/private-allowed',
      headers: { authorization: 'Bearer restricted' }
    })
    expect(allowed.statusCode).toBe(200)
    expect(allowed.json().data).toEqual({
      restrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED]
    })
    expect(calls).toEqual(['public-allowed'])
    const normal = await server.inject({
      method: 'GET',
      url: '/api/test/private-allowed',
      headers: { authorization: 'Bearer normal' }
    })
    expect(normal.json().data).toEqual({ restrictions: [] })
    await server.close()
  })

  it('rejects unknown restriction declarations at registration', () => {
    const api = new ApiRegistry()
    const invalid = {
      id: 'test.unknown.restriction',
      method: 'GET',
      path: '/api/test/unknown',
      access: { type: 'public' },
      allowSessionRestrictions: ['NOT_A_RESTRICTION'],
      handler: () => 'ok'
    }
    expect(() =>
      api.register(invalid as unknown as Parameters<ApiRegistry['register']>[0])
    ).toThrow(/unknown session restriction/)
  })
})
