import { describe, expect, it } from 'vitest'
import type { RequestContext } from '@comlino/base'
import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import { apiComponent, httpComponent } from '@comlino/service'
import {
  consoleEntities,
  type IamService,
  type IdentityService
} from '@comlino/console'
import { adminContributionSource, adminRealmEntities, createAdminComponents } from '@comlino/admin'
import { AdminUserService } from '../src/identity/service/admin-user.service.js'
import { AdminUserRepository } from '../src/identity/repository/admin-user.repository.js'

const APP_ID = 'admin-user-classification-test'
const KEY = Buffer.alloc(32, 71).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 72).toString('base64')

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

async function startAdmin() {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny', requireAccessDeclaration: true, csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY', masking: true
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
    db: app.ctx.get('database') as DatabaseService,
    iam: app.ctx.get('iam') as IamService,
    identity: app.ctx.get('identity') as IdentityService
  }
}

describe('Admin user classification', () => {
  it('defaults userType to opt and persists free-form userType and reserved realm', async () => {
    const { app, db, iam, identity } = await startAdmin()
    try {
      const service = new AdminUserService({ identity, iam, db })
      const defaults = await service.createUser(actor, {
        username: 'ops-default',
        password: 'correct horse battery'
      })
      expect(defaults.userType).toBe('opt')
      expect(defaults.realm).toBeUndefined()

      const created = await service.createUser(actor, {
        username: 'ops-staff',
        password: 'correct horse battery',
        userType: ' staff ',
        realm: ' tenant-prod '
      })
      expect(created.userType).toBe('staff')
      expect(created.realm).toBe('tenant-prod')

      const repository = new AdminUserRepository(db, APP_ID)
      const row = await repository.findByUsername('ops-staff')
      expect(row?.userType).toBe('staff')
      expect(row?.realm).toBe('tenant-prod')

      expect(await identity.getUser(created.id)).toMatchObject({
        userType: 'staff',
        realm: 'tenant-prod'
      })
      const listed = await identity.listUsers()
      expect(listed.find((user) => user.id === created.id)).toMatchObject({
        userType: 'staff',
        realm: 'tenant-prod'
      })

      const blank = await service.createUser(actor, {
        username: 'ops-blank',
        password: 'correct horse battery',
        userType: '   ',
        realm: '   '
      })
      expect(blank.userType).toBe('opt')
      expect(blank.realm).toBeUndefined()
    } finally {
      await app.stop()
    }
  })

  it('rejects classification or realm values longer than the column limit', async () => {
    const { app, db, iam, identity } = await startAdmin()
    try {
      const service = new AdminUserService({ identity, iam, db })
      await expect(
        service.createUser(actor, {
          username: 'ops-long-type',
          password: 'correct horse battery',
          userType: 'x'.repeat(33)
        })
      ).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' },
        details: [{ field: 'userType' }]
      })
      await expect(
        service.createUser(actor, {
          username: 'ops-long-realm',
          password: 'correct horse battery',
          realm: 'r'.repeat(33)
        })
      ).rejects.toMatchObject({
        status: { code: 'COMMON.VALIDATION_FAILED' },
        details: [{ field: 'realm' }]
      })
    } finally {
      await app.stop()
    }
  })
})
