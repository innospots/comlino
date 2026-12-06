import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'
import { ArtifactStore, ExtensionInstaller, loadDeployment } from '@comlino/extensions'
import { stringify as stringifyYaml } from 'yaml'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const KEY = Buffer.alloc(32, 8).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 9).toString('base64')

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'comlino-plugin-'))
  dirs.push(root)
  const ext = join(root, 'source-extension')
  await mkdir(join(ext, 'dist'), { recursive: true })
  await writeFile(
    join(ext, 'extension.yaml'),
    stringifyYaml({
      schemaVersion: '1.0',
      id: 'example.plugin',
      name: 'Example Plugin',
      version: '0.1.0',
      publisher: 'example',
      license: 'MIT',
      category: 'domain',
      targets: ['portal'],
      compatibility: { comlino: '^1.0.0', cordis: '>=4.0.0-rc.0', databases: ['sqlite'] },
      dependencies: { extensions: {}, optionalExtensions: {} },
      backend: { contributions: './dist/contributions.js', components: { shared: './dist/component.js' } },
      lifecycle: { activation: 'restart', preserveData: true }
    })
  )
  await writeFile(join(ext, 'package.json'), JSON.stringify({ name: 'example.plugin', version: '0.1.0', type: 'module' }))
  await writeFile(
    join(ext, 'dist', 'contributions.js'),
    `export function contribute(registrar) {
      registrar.resources([{ code: 'example.plugin.items:list', labelKey: 'example.plugin.items.list', scope: 'tenant', targets: ['portal'] }])
    }\n`
  )
  await writeFile(
    join(ext, 'dist', 'component.js'),
    `function component(ctx) {
      const api = ctx.get('api')
      api.register({
        id: 'example.plugin.items.list',
        method: 'GET',
        path: '/api/plugin/items',
        access: { type: 'resource', resource: 'example.plugin.items:list', scope: 'tenant' },
        handler: () => ({ items: [{ id: 'p1', name: 'Plugin item' }], total: 1, page: 1, pageSize: 1 })
      })
    }
    component.inject = ['api']
    export default component\n`
  )
  const store = new ArtifactStore(join(root, 'extensions'), { allowUnsigned: true })
  const installer = new ExtensionInstaller({
    store,
    desiredPath: join(root, 'config', 'extensions.yaml'),
    lockPath: join(root, 'config', 'extensions.lock.yaml'),
    framework: { comlino: '1.0.0', cordis: '4.0.0', database: 'sqlite', target: 'portal' },
    allowUnsigned: true
  })
  const installed = await installer.installDirectory(ext)
  await installer.enable({ id: installed.artifact.id, version: installed.artifact.version, targets: { portal: true } })
  await installer.apply(await installer.plan())
  const deployment = await loadDeployment({
    root,
    target: 'portal',
    database: 'sqlite',
    allowUnsigned: true,
    verifyLock: true
  })
  expect(deployment.sources.map((source) => source.extensionId)).toEqual(['example.plugin'])
  expect(deployment.components).toHaveLength(1)

  const yamlRoot = join(root, 'app-yaml')
  await mkdir(join(yamlRoot, 'pages'), { recursive: true })
  await writeFile(
    join(yamlRoot, 'pages', 'home.page.yaml'),
    `dsl: '1.0'\npage:\n  id: example.home\n  title: Home\naccess:\n  type: public\nbody:\n  type: Page\n`
  )
  await writeFile(join(yamlRoot, 'sitemap.yaml'), `pages:\n  - id: example.home\n    path: /\n`)
  const config: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'plugin-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
  const preset = createPortalPreset({ applicationId: 'plugin-app', listen: false })
  const app = new ComlinoApplication({
    applicationId: 'plugin-app',
    realm: 'portal',
    target: 'portal',
    config: new ConfigService(config, root),
    sources: [preset.source, ...deployment.sources],
    components: [...preset.components, ...deployment.components],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: { memory: true, createSchema: true, entities: preset.entities }
    }
  })
  await app.start()
  return { app, root }
}

describe('installed extension integration', () => {
  it('mounts contributions and routes without modifying application code', async () => {
    const { app } = await setup()
    try {
      const server = app.ctx.get('http') as { inject(input: unknown): Promise<{ statusCode: number; json(): any }> }
      const register = await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'plugin-user', password: 'correct horse battery' }
      })
      expect(register.statusCode).toBe(201)
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'plugin-user', password: 'correct horse battery' }
      })
      const token = login.json().data.token
      const tenant = await server.inject({
        method: 'POST',
        url: '/api/tenants',
        headers: { authorization: `Bearer ${token}` },
        payload: { name: 'Plugin Tenant', code: 'plugin-tenant' }
      })
      expect(tenant.statusCode).toBe(201)
      const tenantId = tenant.json().data.id
      const items = await server.inject({
        method: 'GET',
        url: '/api/plugin/items',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId }
      })
      expect(items.statusCode).toBe(200)
      expect(items.json().data.items[0].name).toBe('Plugin item')
      const blocked = await server.inject({ method: 'GET', url: '/api/plugin/items' })
      expect(blocked.statusCode).toBe(401)
    } finally {
      await app.stop()
    }
  })
})
