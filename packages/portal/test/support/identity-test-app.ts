import { ComlinoApplication } from '@comlino/core/runtime'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import type { DatabaseService } from '@comlino/core/database'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import type { HttpServer } from '@comlino/service'
import { apiComponent, httpComponent } from '@comlino/service'
import { consoleEntities } from '@comlino/console'
import { createPortalComponents, portalContributionSource, portalRealmEntities } from '@comlino/portal'

const KEY = Buffer.alloc(32, 41).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 42).toString('base64')
const APP_ID = 'identity-test-app'

export interface IdentityTestAppOptions {
  otp?: NonNullable<ApplicationConfig['security']>['otp']
}

export async function startIdentityTestApp(options: IdentityTestAppOptions = {}) {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
      masking: true,
      ...(options.otp !== undefined ? { otp: options.otp } : {})
    }
  }
  const app = new ComlinoApplication({
    applicationId: APP_ID,
    realm: 'portal',
    target: 'portal',
    config: new ConfigService(value, process.cwd()),
    sources: [portalContributionSource()],
    components: [
      ...createPortalComponents({ applicationId: APP_ID }),
      apiComponent(),
      httpComponent({
        listen: false,
        after: ['portalEndpoints', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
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
  return {
    app,
    server: app.ctx.get('http') as HttpServer,
    db: app.ctx.get('database') as DatabaseService,
    events: app.ctx.get('domainEvents') as EventBus,
    tokens: (app.ctx.get('security') as SecurityService).tokens
  }
}
