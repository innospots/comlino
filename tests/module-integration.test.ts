import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'
import { ArtifactStore, ExtensionInstaller, loadDeployment } from '@comlino/extensions'
import type { PactorResourceLoader, WebHostService } from '@comlino/web'
import { stringify as stringifyYaml } from 'yaml'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const KEY = Buffer.alloc(32, 8).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 9).toString('base64')

/** Write a `dist-module/` tree the way `pactor module build` emits it. */
async function writePackedModule(moduleDir: string, manifestId = 'pactor-app-profile'): Promise<void> {
  await mkdir(join(moduleDir, 'dsl'), { recursive: true })
  await mkdir(join(moduleDir, 'assets'), { recursive: true })
  await writeFile(join(moduleDir, 'assets', 'logo.svg'), '<svg/>')
  await writeFile(
    join(moduleDir, 'manifest.json'),
    JSON.stringify({
      schemaVersion: '1',
      id: manifestId,
      name: 'profile',
      version: '0.1.0',
      basePath: '/profile',
      sitemap: 'dsl/sitemap.yaml',
      dslRoot: 'dsl',
      assetsRoot: 'assets',
      clientEntry: 'client/index.js'
    })
  )
  await writeFile(
    join(moduleDir, 'dsl', 'sitemap.yaml'),
    `id: profile
pages:
  - id: overview
    path: /overview
    title: 概览
menus:
  - { id: ignored, type: page, pageId: overview, title: 不应下发 }
`
  )
  await writeFile(
    join(moduleDir, 'dsl', 'overview.yaml'),
    `dsl: '1.0'
page:
  id: overview
  title: 概览
body:
  type: Page
  props:
    title: 概览
`
  )
}

async function setup(options: { packedId?: string; start?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'comlino-module-int-'))
  dirs.push(root)
  const ext = join(root, 'source-extension')
  await mkdir(join(ext, 'dist'), { recursive: true })
  // The extension ships a packed Pactor module and declares it in the manifest.
  await writePackedModule(join(ext, 'module', 'dist-module'), options.packedId)
  await writeFile(
    join(ext, 'extension.yaml'),
    stringifyYaml({
      schemaVersion: '1.0',
      id: 'example.profile',
      name: 'Example Profile',
      version: '0.1.0',
      publisher: 'example',
      license: 'MIT',
      category: 'fullstack',
      targets: ['portal'],
      compatibility: { comlino: '^1.0.0', cordis: '>=4.0.0-rc.0', databases: ['sqlite'] },
      dependencies: { extensions: {}, optionalExtensions: {} },
      frontend: { modules: [{ id: 'pactor-app-profile', path: './module', targets: ['portal'] }] },
      lifecycle: { activation: 'restart', preserveData: true }
    })
  )
  await writeFile(join(ext, 'package.json'), JSON.stringify({ name: 'example.profile', version: '0.1.0', type: 'module' }))
  await writeFile(
    join(ext, 'dist', 'contributions.js'),
    `export function contribute(registrar) {
      registrar.resources([{ code: 'profile.preference:read', labelKey: 'profile.preference.read', scope: 'tenant', targets: ['portal'] }])
    }\n`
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
  const deployment = await loadDeployment({ root, target: 'portal', database: 'sqlite', allowUnsigned: true, verifyLock: true })

  const yamlRoot = join(root, 'app-yaml')
  await mkdir(join(yamlRoot, 'pages'), { recursive: true })
  await mkdir(join(yamlRoot, 'layouts'), { recursive: true })
  await writeFile(
    join(yamlRoot, 'layouts', 'admin.layout.yaml'),
    `dsl: '1.0'
body:
  type: Layout
  children:
    - type: Content
      children:
        - type: PageOutlet
`
  )
  await writeFile(
    join(yamlRoot, 'pages', 'home.page.yaml'),
    `dsl: '1.0'
page:
  id: example.home
  title: Home
access:
  type: public
body:
  type: Page
`
  )
  await writeFile(
    join(yamlRoot, 'sitemap.yaml'),
    `pages:
  - id: example.home
    path: /
    title: Home
menus:
  - { id: home, type: page, pageId: example.home, title: 首页 }
  - { id: profile, type: page, pageId: "pactor-app-profile:overview", path: /profile/overview, title: 个人资料 }
  - { id: error-404, type: page, pageId: comlino.error.404, title: Not found, hidden: true }
  - { id: error-forbidden, type: page, pageId: comlino.error.forbidden, title: Forbidden, hidden: true }
  - { id: error-internal, type: page, pageId: comlino.error.internal, title: Internal error, hidden: true }
`
  )
  const config: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'module-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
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
  const preset = createPortalPreset({ applicationId: 'module-app', listen: false })
  const app = new ComlinoApplication({
    applicationId: 'module-app',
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
  if (options.start === false) return { app, root, deployment }
  await app.start()
  return { app, root, deployment }
}

describe('extension-declared frontend modules', () => {
  it('registers the packed module without touching the application config', async () => {
    const { app } = await setup()
    try {
      const web = app.ctx.get('web') as WebHostService
      const snapshot = app.ctx.get('contributions') as { modules: ReadonlyArray<{ id: string }> }
      // The console preset declares its own module, and the extension adds the
      // packed one — both reach the snapshot without any config edit.
      expect(snapshot.modules.map((module) => module.id)).toEqual(['comlino.shared-ui', 'comlino.portal-ui', 'pactor-app-profile'])

      // Pages are namespaced and routed under the module base path.
      const pages = web.allPageRoutes()
      expect(pages).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'example.home', path: '/' }),
          expect.objectContaining({ id: 'pactor-app-profile:overview', path: '/profile/overview' })
        ])
      )
      // The application's own menus come first and are never replaced...
      const menuIds = web.allMenus().map((menu) => menu.id)
      expect(menuIds.slice(0, 2)).toEqual(['home', 'profile'])
      // ...and module menu declarations are ignored: the app sitemap is the only
      // navigation source.
      expect(menuIds).not.toContain('pactor-app-profile:ignored')
      expect(new Set(menuIds).size).toBe(menuIds.length)
      // Packed assets are mounted for the module version.
      expect(web.assetMounts()).toEqual([
        { prefix: '/modules/pactor-app-profile/0.1.0', root: expect.stringContaining('dist-module/assets') }
      ])
    } finally {
      await app.stop()
    }
  })

  it('serves the Pactor-native sitemap and page endpoints', async () => {
    const { app } = await setup()
    try {
      const server = app.ctx.get('http') as {
        inject(input: unknown): Promise<{ statusCode: number; json(): any }>
      }
      // Anonymous sitemap: only public pages. Module pages are private by
      // default, so `pactor-app-profile:overview` is correctly filtered out and
      // its menu entry disappears with it.
      const sitemap = await server.inject({ method: 'GET', url: '/api/sitemap' })
      expect(sitemap.statusCode).toBe(200)
      const body = sitemap.json()
      expect(body.resourceType).toBe('sitemap')
      expect(body.layout).toBe('admin')
      expect(Object.keys(body.layouts)).toEqual(['admin'])
      expect(body.auth).toEqual({ loginPath: '/login' })
      expect(body.user).toBeUndefined()
      // Public pages only. The console module contributes three public error
      // pages, which is the point: a signed-out visitor must be able to see 404 /
      // 403 / 500 inside the shell instead of hitting a dead end.
      expect(body.pages.map((page: { id: string }) => page.id).sort()).toEqual([
        'comlino.error.404',
        'comlino.error.forbidden',
        'comlino.error.internal',
        'example.home'
      ])
      // Visible menus are the application's alone. Error pages contribute
      // `hidden` entries: the client guard needs the route, the sidebar must not
      // show it.
      const menus = body.menus as Array<{ id: string; hidden?: boolean }>
      expect(menus.filter((menu) => menu.hidden !== true).map((menu) => menu.id)).toEqual(['home'])
      expect(menus.filter((menu) => menu.hidden === true).map((menu) => menu.id).sort()).toEqual([
        'error-404',
        'error-forbidden',
        'error-internal'
      ])

      // Module pages are private by default: anonymous direct access is 403,
      // proving page authorization is independent from the sitemap.
      expect((await server.inject({ method: 'GET', url: '/api/pages/pactor-app-profile:overview' })).statusCode).toBe(401)
      expect((await server.inject({ method: 'GET', url: '/api/pages/nope' })).statusCode).toBe(404)

      // After login the module page is served as a PageResource envelope.
      const register = await server.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { username: 'module-user', password: 'correct horse battery' }
      })
      expect(register.statusCode).toBe(201)
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'module-user', password: 'correct horse battery' }
      })
      const token = login.json().data.token as string

      const page = await server.inject({
        method: 'GET',
        url: '/api/pages/pactor-app-profile:overview',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(page.statusCode).toBe(200)
      const pageBody = page.json()
      expect(pageBody.resourceType).toBe('page')
      expect(pageBody.dslVersion).toBe('1.0')
      expect(pageBody.schema.page.id).toBe('overview')

      // The authenticated sitemap now includes the module page and the app-owned
      // menu entry that references it.
      const authed = await server.inject({
        method: 'GET',
        url: '/api/sitemap',
        headers: { authorization: `Bearer ${token}` }
      })
      const authedBody = authed.json()
      expect(authedBody.user.id).toBeTruthy()
      expect(authedBody.pages).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'pactor-app-profile:overview', path: '/profile/overview' })
        ])
      )
      const servedMenuIds = authedBody.menus.map((menu: { id: string }) => menu.id)
      expect(servedMenuIds.slice(0, 2)).toEqual(['home', 'profile'])
      expect(servedMenuIds).not.toContain('pactor-app-profile:ignored')

      // Fragment envelopes 404 for unknown ids.
      expect((await server.inject({ method: 'GET', url: '/api/fragments/nope' })).statusCode).toBe(404)

      // The legacy runtime routes are gone.
      for (const removed of ['/api/runtime/bootstrap', '/api/runtime/sitemap', '/api/runtime/modules']) {
        expect((await server.inject({ method: 'GET', url: removed })).statusCode).toBe(404)
      }
    } finally {
      await app.stop()
    }
  })

  it('reports each frontend module with the digest of the artifact that ships it', async () => {
    // The client bundle records modules; the lock records extensions. The web gate
    // can only compare them if the deployment exposes the module -> digest link,
    // which is what detects a repack keeping the same version.
    const { deployment } = await setup({ start: false })
    const digest = deployment.moduleDigests.get('pactor-app-profile')
    expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(digest).toBe(deployment.artifacts[0]?.digest)
  })

  it('fails startup when the declared module id disagrees with the packed manifest', async () => {
    // The extension declares `pactor-app-profile` but its packed manifest
    // claims a different id; the loader must refuse rather than silently
    // namespacing pages under the wrong id.
    const { app } = await setup({ packedId: 'someone-else', start: false })
    await expect(app.start()).rejects.toThrow(/Module id mismatch/)
  })
})
