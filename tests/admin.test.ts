import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createAdminPreset, seedAdminSuperRole } from '@comlino/admin'
import { PermissionGrantEntity, type IdentityService } from '@comlino/console'
import type { DatabaseService } from '@comlino/core/database'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const KEY = Buffer.alloc(32, 1).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 2).toString('base64')

describe('admin preset', () => {
  it('does not mount tenant workspace capabilities in Admin even when requested', () => {
    const preset = createAdminPreset({
      applicationId: 'admin-app',
      listen: false,
      capabilities: { workspace: true, project: true }
    })
    const ids = preset.components.map((component) => component.id)
    expect(ids).not.toContain('console.organizations')
    expect(ids).not.toContain('console.workspaces')
    expect(ids).not.toContain('console.projects')
    expect(preset.entities.map((entity) => entity.name)).not.toContain('WorkspaceEntity')
    expect(preset.entities.map((entity) => entity.name)).not.toContain('ProjectEntity')
  })

  it('bootstraps an operator role and exposes controlled operations APIs', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-admin-'))
    dirs.push(root)
    const yamlRoot = join(root, 'yaml')
    await mkdir(join(yamlRoot, 'pages'), { recursive: true })
    await writeFile(join(yamlRoot, 'pages', 'home.page.yaml'), `dsl: '1.0'\npage:\n  id: admin.home\nbody:\n  type: Page\n`)
    await writeFile(join(yamlRoot, 'sitemap.yaml'), `pages:\n  - id: admin.home\n    path: /\n`)
    const config: ApplicationConfig = {
      schemaVersion: '1.0',
      application: { id: 'admin-app', realm: 'admin', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
    const preset = createAdminPreset({ applicationId: 'admin-app', listen: false })
    const app = new ComlinoApplication({
      applicationId: 'admin-app',
      realm: 'admin',
      target: 'admin',
      config: new ConfigService(config, root),
      sources: [preset.source],
      components: preset.components,
      core: {
        security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
        database: { memory: true, createSchema: true, entities: preset.entities }
      }
    })
    await app.start()
    try {
      const server = app.ctx.get('http') as { inject(input: unknown): Promise<{ statusCode: number; json(): any }> }
      const register = await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'operator', password: 'correct horse battery' }
      })
      expect(register.statusCode).toBe(401)
      const identity = app.ctx.get('identity') as IdentityService
      const { id: userId } = await identity.register({ username: 'operator', password: 'correct horse battery' })
      const seeded = await seedAdminSuperRole(app.ctx, { userId })
      expect(seeded.roleId).toBeTruthy()
      const db = app.ctx.get('database') as DatabaseService
      const legacyGrant = await db.withEntityManager((em) => em.nativeUpdate(
        PermissionGrantEntity,
        { applicationId: 'admin-app', realm: 'admin', roleId: seeded.roleId, resourceKey: 'admin.iam.role:list' },
        { resourceKey: 'iam.role:list' }
      ))
      expect(legacyGrant).toBe(1)
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'operator', password: 'correct horse battery' }
      })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token
      const roles = await server.inject({
        method: 'GET',
        url: '/api/iam/roles',
        headers: { authorization: 'Bearer ' + token }
      })
      expect(roles.statusCode).toBe(200)
      const unauthorized = await server.inject({ method: 'GET', url: '/api/operations/tenants' })
      expect(unauthorized.statusCode).toBe(401)
      const tenants = await server.inject({
        method: 'GET',
        url: '/api/operations/tenants',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(tenants.statusCode).toBe(200)
      expect(tenants.json().data).toEqual({ items: [], total: 0, page: 1, pageSize: 20 })
      const users = await server.inject({
        method: 'GET',
        url: '/api/operations/users',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(users.statusCode).toBe(200)
      expect(users.json().data.total).toBe(0)
      const audit = app.ctx.get('audit') as {
        listOperations(filter: { action: string }): Promise<{ total: number }>
      }
      expect((await audit.listOperations({ action: 'operations.tenants.list' })).total).toBeGreaterThan(0)
    } finally {
      await app.stop()
    }
  })
})
