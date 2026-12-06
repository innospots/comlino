import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset, type PortalProfile } from '@comlino/portal'

const dirs: string[] = []
const KEY = Buffer.alloc(32, 11).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 12).toString('base64')

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function startPortal(profile: PortalProfile, tenant?: { code: string; name: string; type: 'TEAM' }) {
  const root = await mkdtemp(join(tmpdir(), `comlino-${profile}-`))
  dirs.push(root)
  const yamlRoot = join(root, 'yaml')
  await mkdir(join(yamlRoot, 'pages'), { recursive: true })
  await writeFile(join(yamlRoot, 'pages', 'home.page.yaml'), "dsl: '1.0'\npage:\n  id: personal.home\nbody:\n  type: Page\n")
  await writeFile(join(yamlRoot, 'sitemap.yaml'), "pages:\n  - id: personal.home\n    path: /\n")
  const config: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'portal-test-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    web: { enabled: true, mode: 'development', resourceRoot: yamlRoot, publicRoot: join(root, 'public'), hmr: false, modules: [] },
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
  const preset = createPortalPreset({ applicationId: 'portal-test-app', profile, tenant, listen: false })
  const app = new ComlinoApplication({
    applicationId: 'portal-test-app',
    realm: 'portal',
    target: 'portal',
    config: new ConfigService(config, root),
    sources: [preset.source],
    components: preset.components,
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: preset.entities }
    }
  })
  await app.start()
  return app
}

type Identity = {
  register(input: unknown): Promise<{ id: string; displayName: string }>
  login(input: unknown): Promise<unknown>
}

describe('Portal personal and single profiles', () => {
  it('provisions a personal tenant and keeps customized profile data on login', async () => {
    const app = await startPortal('personal')
    try {
      const identity = app.ctx.get('identity') as Identity
      const user = await identity.register({
        username: 'personal-user',
        password: 'correct horse battery',
        displayName: 'Personal User'
      })
      const tenants = app.ctx.get('tenants') as { listForUser(userId: string): Promise<Array<{ id: string; type: string }>> }
      const profiles = app.ctx.get('tenantProfiles') as {
        get(tenantId: string): Promise<{ displayName?: string } | undefined>
        upsert(tenantId: string, input: { displayName: string }): Promise<unknown>
      }
      const userTenants = await tenants.listForUser(user.id)
      expect(userTenants).toHaveLength(1)
      expect(userTenants[0]?.type).toBe('PERSONAL')
      const tenantId = userTenants[0]!.id
      expect((await profiles.get(tenantId))?.displayName).toBe('Personal User')

      await profiles.upsert(tenantId, { displayName: 'Custom Profile' })
      await identity.login({ username: 'personal-user', password: 'correct horse battery' })
      expect((await profiles.get(tenantId))?.displayName).toBe('Custom Profile')
    } finally {
      await app.stop()
    }
  })

  it('provisions one fixed team and a basic profile for single mode', async () => {
    const app = await startPortal('single', { code: 'fixed-team', name: 'Fixed Team', type: 'TEAM' })
    try {
      const identity = app.ctx.get('identity') as Identity
      const first = await identity.register({
        username: 'first-user',
        password: 'correct horse battery',
        displayName: 'First User'
      })
      const second = await identity.register({
        username: 'second-user',
        password: 'correct horse battery',
        displayName: 'Second User'
      })
      const tenants = app.ctx.get('tenants') as { listForUser(userId: string): Promise<Array<{ id: string; type: string; name: string }>> }
      const profiles = app.ctx.get('tenantProfiles') as { get(tenantId: string): Promise<{ displayName?: string } | undefined> }
      const firstTenants = await tenants.listForUser(first.id)
      const secondTenants = await tenants.listForUser(second.id)
      expect(firstTenants).toHaveLength(1)
      expect(firstTenants[0]).toMatchObject({ type: 'TEAM', name: 'Fixed Team' })
      expect(secondTenants[0]?.id).toBe(firstTenants[0]?.id)
      expect((await profiles.get(firstTenants[0]!.id))?.displayName).toBe('First User')
    } finally {
      await app.stop()
    }
  })
})
