import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import { IDENTITY_OTP_SEND_EVENT, type IdentityOtpSendPayload } from '@comlino/base'
import { createPortalPreset } from '@comlino/portal'
import type { IdentityService, OtpService } from '@comlino/console'
import { PortalRegistrationService } from '../src/identity/service/portal-registration.service.js'
import { PortalContactBindingService } from '../src/identity/service/portal-contact-binding.service.js'
import { PortalPasswordResetService } from '../src/identity/service/portal-password-reset.service.js'

const dirs: string[] = []
const KEY = Buffer.alloc(32, 51).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 52).toString('base64')
const APP_ID = 'portal-otp-services'
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function startPortal(verificationEnabled: boolean) {
  const root = await mkdtemp(join(tmpdir(), 'comlino-portal-otp-'))
  dirs.push(root)
  const yamlRoot = join(root, 'yaml')
  await mkdir(join(yamlRoot, 'pages'), { recursive: true })
  await writeFile(join(yamlRoot, 'pages', 'home.page.yaml'), "dsl: '1.0'\npage:\n  id: personal.home\nbody:\n  type: Page\n")
  await writeFile(join(yamlRoot, 'sitemap.yaml'), "pages:\n  - id: personal.home\n    path: /\n")
  const config: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    web: { enabled: true, mode: 'development', resourceRoot: yamlRoot, publicRoot: join(root, 'public'), hmr: false, modules: [] },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny', requireAccessDeclaration: true, csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY', masking: true, otp: { enabled: verificationEnabled }
    }
  }
  const preset = createPortalPreset({ applicationId: APP_ID, profile: 'personal', listen: false })
  const app = new ComlinoApplication({
    applicationId: APP_ID, realm: 'portal', target: 'portal',
    config: new ConfigService(config, root),
    sources: [preset.source], components: preset.components,
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: preset.entities }
    }
  })
  await app.start()
  const security = app.ctx.get('security') as SecurityService
  return {
    app,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    identity: app.ctx.get('identity') as IdentityService,
    otp: app.ctx.get('identityOtp') as OtpService,
    passwords: security.passwords
  }
}

describe('Portal identity OTP services', () => {
  it('registers with email verification, binds contacts and resets password', async () => {
    const { app, db, events, identity, otp, passwords } = await startPortal(true)
    try {
      const delivered: IdentityOtpSendPayload[] = []
      events.subscribe<IdentityOtpSendPayload>(IDENTITY_OTP_SEND_EVENT, (event) => {
        delivered.push(event.payload)
      })
      const registration = new PortalRegistrationService({
        applicationId: APP_ID, db, identity, otp, verificationEnabled: true
      })
      await registration.requestOtp({ email: 'new@example.com' })
      expect(delivered[0]?.purpose).toBe('register')
      const user = await registration.register({
        email: 'new@example.com', password: 'correct horse battery', code: delivered[0]!.code
      })
      expect(user.contactBindingRequired).toBe(true)

      const contactBinding = new PortalContactBindingService({
        applicationId: APP_ID, db, otp, verificationEnabled: true
      })
      const principal = { id: user.id, kind: 'user' as const, realm: 'portal' as const }
      await contactBinding.sendCode(principal, { phone: '13800000010' })
      const bindEvent = delivered.at(-1)!
      expect(bindEvent.purpose).toBe('bind_phone')
      await contactBinding.bind(principal, { phone: '13800000010', code: bindEvent.code })
      const profile = await identity.me(principal)
      expect(profile.phone).toBe('13800000010')
      expect(profile.contactBindingRequired).toBe(false)

      const passwordReset = new PortalPasswordResetService({
        applicationId: APP_ID, db, otp, passwords
      })
      await passwordReset.requestReset({ phone: '13800000010' })
      const resetEvent = delivered.at(-1)!
      await passwordReset.resetPassword({
        phone: '13800000010', code: resetEvent.code, newPassword: 'new password 456'
      })
      await expect(
        identity.login({ username: 'new@example.com', password: 'correct horse battery' })
      ).rejects.toBeDefined()
      expect((await identity.login({ username: 'new@example.com', password: 'new password 456' })).user.id).toBe(user.id)
    } finally {
      await app.stop()
    }
  })

  it('requires exactly one identifier and rejects taken registration targets', async () => {
    const { app, db, identity, otp } = await startPortal(true)
    try {
      const registration = new PortalRegistrationService({
        applicationId: APP_ID, db, identity, otp, verificationEnabled: true
      })
      await expect(registration.requestOtp({})).rejects.toMatchObject({ status: { code: 'COMMON.VALIDATION_FAILED' } })
      await identity.register({ email: 'taken@example.com', password: 'correct horse battery' })
      await expect(registration.requestOtp({ email: 'taken@example.com' })).rejects.toMatchObject({ args: { field: 'email' } })
      await expect(
        registration.register({ email: 'fresh@example.com', password: 'correct horse battery' })
      ).rejects.toMatchObject({ status: { code: 'CONSOLE.OTP_REQUIRED' } })
    } finally {
      await app.stop()
    }
  })
})
