import { describe, expect, it } from 'vitest'
import type { RequestContext } from '@comlino/base'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import {
  consoleEntities,
  type IamService,
  type IdentityService,
  type OtpService
} from '@comlino/console'
import { adminContributionSource, adminRealmEntities, createAdminComponents } from '@comlino/admin'
import { AdminUserService } from '../src/identity/service/admin-user.service.js'

const APP_ID = 'admin-otp-test'
const KEY = Buffer.alloc(32, 61).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 62).toString('base64')

async function startAdmin(otpEnabled: boolean) {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny', requireAccessDeclaration: true, csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY', masking: true, otp: { enabled: otpEnabled }
    }
  }
  const app = new ComlinoApplication({
    applicationId: APP_ID, realm: 'admin', target: 'admin',
    config: new ConfigService(value, process.cwd()),
    sources: [adminContributionSource({ workspace: false, project: false })],
    components: [
      ...createAdminComponents({ applicationId: APP_ID, capabilities: { workspace: false, project: false } }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: ['adminEndpoints', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
        authorizationService: 'iam', authService: 'identity', auditService: 'audit'
      })
    ],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: {
        memory: true, createSchema: true,
        entities: consoleEntities('admin', adminRealmEntities, { workspace: false, project: false })
      }
    }
  })
  await app.start()
  return {
    app,
    server: app.ctx.get('http') as HttpServer,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    identity: app.ctx.get('identity') as IdentityService,
    otp: app.ctx.get('identityOtp') as OtpService
  }
}

describe('Admin identity OTP', () => {
  it('binds contact and resets password against adm tables', async () => {
    const { app, server, events, identity } = await startAdmin(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<IdentityOtpSendPayload>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const admin = await identity.register({ username: 'admin-user', email: 'admin@example.com', password: 'correct horse battery' })
      const login = await server.inject({
        method: 'POST', url: '/api/auth/login',
        payload: { username: 'admin-user', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string

      const otpRes = await server.inject({
        method: 'POST', url: '/api/auth/contact/otp',
        headers: { authorization: `Bearer ${token}` }, payload: { phone: '13800000030' }
      })
      expect(otpRes.statusCode).toBe(200)
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.realm).toBe('admin')
      const bind = await server.inject({
        method: 'POST', url: '/api/auth/contact/bind',
        headers: { authorization: `Bearer ${token}` },
        payload: { phone: '13800000030', code: bindEvent.code }
      })
      expect(bind.statusCode).toBe(200)

      const forgot = await server.inject({
        method: 'POST', url: '/api/auth/password/forgot', payload: { phone: '13800000030' }
      })
      expect(forgot.statusCode).toBe(200)
      const resetEvent = delivered.at(-1)!
      expect(resetEvent.realm).toBe('admin')
      const reset = await server.inject({
        method: 'POST', url: '/api/auth/password/reset',
        payload: { phone: '13800000030', code: resetEvent.code, newPassword: 'new password 456' }
      })
      expect(reset.statusCode).toBe(200)
      await expect(identity.login({ username: 'admin-user', password: 'correct horse battery' })).rejects.toBeDefined()
      expect((await identity.login({ username: 'admin-user', password: 'new password 456' })).user.id).toBe(admin.id)
    } finally {
      await app.stop()
    }
  })

  it('creates admin users with phone through AdminUserService', async () => {
    const { app, identity } = await startAdmin(false)
    try {
      const db = app.ctx.get('database') as DatabaseService
      const iam = app.ctx.get('iam') as IamService
      const service = new AdminUserService({ identity, iam, db })
      const actor: RequestContext = {
        applicationId: APP_ID,
        realm: 'admin',
        requestId: 'test-request',
        traceId: 'test-trace',
        principal: { id: 'usr_actor', kind: 'user', realm: 'admin', scopeKey: 'system' },
        scope: { type: 'system' },
        locale: 'en-US',
        timezone: 'UTC'
      }
      const created = await service.createUser(actor, {
        username: 'created-admin', password: 'correct horse battery', phone: '13800000031'
      })
      expect(created.phone).toBe('13800000031')
      await expect(
        service.createUser(actor, {
          username: 'created-admin-2', password: 'correct horse battery', phone: '13800000031'
        })
      ).rejects.toMatchObject({ args: { field: 'phone' } })
    } finally {
      await app.stop()
    }
  })
})
