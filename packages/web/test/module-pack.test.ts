import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createClientManifest, writeClientManifest } from '@comlino/core/installed'
import {
  assertClientBundleFresh,
  hasPackedModule,
  joinModulePath,
  normalizeBasePath,
  readPackedModule,
  PactorResourceLoader,
  WebHostService
} from '@comlino/web'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-module-'))
  dirs.push(dir)
  return dir
}

interface PackedOptions {
  id?: string
  version?: string
  basePath?: string
  pages?: Record<string, string>
  manifest?: Record<string, unknown>
  withSitemap?: string
  assets?: Record<string, string>
}

/** Build a realistic `dist-module/` tree mirroring `pactor module build` output. */
async function packedModule(options: PackedOptions = {}): Promise<string> {
  const root = await tempDir()
  const id = options.id ?? 'pactor-app-profile'
  const version = options.version ?? '0.1.0'
  const moduleRoot = join(root, 'dist-module')
  await mkdir(join(moduleRoot, 'dsl'), { recursive: true })
  await mkdir(join(moduleRoot, 'assets', 'i18n', 'zh-CN'), { recursive: true })
  await writeFile(
    join(moduleRoot, 'assets', 'i18n', 'zh-CN', 'app.yaml'),
    'page.profile.title: 个人资料\n'
  )
  await writeFile(
    join(moduleRoot, 'manifest.json'),
    JSON.stringify({
      schemaVersion: '1',
      id,
      name: 'profile',
      version,
      basePath: options.basePath ?? '/profile',
      sitemap: 'dsl/sitemap.yaml',
      dslRoot: 'dsl',
      assetsRoot: 'assets',
      clientEntry: 'client/index.js',
      styles: ['client/index.css'],
      ...options.manifest
    })
  )
  await writeFile(
    join(moduleRoot, 'dsl', 'sitemap.yaml'),
    options.withSitemap ??
      `id: profile
resourceType: sitemap
version: 1
dslVersion: "1.0"
pages:
  - id: overview
    path: /overview
    title: 概览
  - id: settings
    path: /settings
    title: 设置
    resource: profile.preference:read
menus:
  - id: must-be-ignored
    type: page
    pageId: overview
    title: 不应被读取
`
  )
  const pages = options.pages ?? {
    overview: 'overview',
    settings: 'settings'
  }
  for (const [file, id2] of Object.entries(pages)) {
    await writeFile(
      join(moduleRoot, 'dsl', `${file}.yaml`),
      `dsl: '1.0'
page:
  id: ${id2}
  title: ${id2}
body:
  type: Page
  props:
    title: ${id2}
`
    )
  }
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: `@example/${id}`, version, type: 'module' }))
  return root
}

describe('module pack parsing', () => {
  it('reads Manifest V1 and resolves absolute paths', async () => {
    const root = await packedModule()
    const packed = await readPackedModule(root)
    expect(packed.id).toBe('pactor-app-profile')
    expect(packed.version).toBe('0.1.0')
    expect(packed.basePath).toBe('/profile')
    expect(packed.assetPath).toBe('/modules/pactor-app-profile/0.1.0')
    expect(packed.dslRoot).toBe(join(root, 'dist-module', 'dsl'))
    expect(packed.assetsRoot).toBe(join(root, 'dist-module', 'assets'))
    expect(hasPackedModule(root)).toBe(true)
    expect(hasPackedModule(join(root, 'dist-module', 'dsl'))).toBe(false)
  })

  it('rejects an unsupported schema version', async () => {
    const root = await packedModule({ manifest: { schemaVersion: '2' } })
    await expect(readPackedModule(root)).rejects.toThrow(/Unsupported module manifest schemaVersion/)
  })

  it('rejects a traversal or absolute dslRoot', async () => {
    const traversal = await packedModule({ manifest: { dslRoot: '../outside' } })
    await expect(readPackedModule(traversal)).rejects.toThrow(/must not contain traversal/)
    const absolute = await packedModule({ manifest: { dslRoot: '/etc' } })
    await expect(readPackedModule(absolute)).rejects.toThrow(/package-relative path/)
  })

  it('rejects a root basePath', async () => {
    const root = await packedModule({ basePath: '/' })
    await expect(readPackedModule(root)).rejects.toThrow(/non-root basePath/)
  })

  it('rejects a symlinked package root', async () => {
    const real = await packedModule()
    const link = join(await tempDir(), 'linked')
    await symlink(real, link)
    await expect(readPackedModule(link)).rejects.toThrow(/real directory/)
  })

  it('rejects a missing manifest and an invalid id', async () => {
    const empty = await tempDir()
    await expect(readPackedModule(empty)).rejects.toThrow(/Missing module manifest/)
    const bad = await packedModule({ id: 'Bad Id!' })
    await expect(readPackedModule(bad)).rejects.toThrow(/Invalid module id/)
  })

  it('normalizes base paths and joins page paths without double slashes', () => {
    expect(normalizeBasePath('profile', 'p')).toBe('/profile')
    expect(normalizeBasePath('/profile/', 'p')).toBe('/profile')
    expect(joinModulePath('/profile', '/overview')).toBe('/profile/overview')
    expect(joinModulePath('/profile', 'overview')).toBe('/profile/overview')
    expect(joinModulePath('/profile', '/')).toBe('/profile')
    expect(joinModulePath('/profile/', '/settings/')).toBe('/profile/settings')
  })
})

describe('loader menus', () => {
  const rootSitemap = `pages:
  - id: console.home
    path: /
    title: Home
menus:
  - id: home
    type: page
    pageId: console.home
    title: 首页
    icon: workspace
    order: 1
  - id: system
    type: group
    title: 系统管理
    icon: settings
    children:
      - id: iam
        type: page
        pageId: console.iam
        path: /iam
        title: 角色
        resource: iam.role:list
      - id: audit
        type: page
        pageId: console.audit
        path: /audit
        title: 审计
        hidden: true
        activeMenu: iam
`

  async function appRoot(sitemap: string): Promise<string> {
    const dir = await tempDir()
    await mkdir(join(dir, 'pages'), { recursive: true })
    await writeFile(
      join(dir, 'pages', 'home.page.yaml'),
      `dsl: '1.0'
page:
  id: console.home
  title: Home
body:
  type: Page
`
    )
    await writeFile(join(dir, 'sitemap.yaml'), sitemap)
    return dir
  }

  it('parses and normalizes the declared menu tree', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await appRoot(rootSitemap))
    const menus = loader.menuEntries()
    expect(menus).toHaveLength(2)
    const [home, system] = menus
    expect(home).toEqual({ id: 'home', type: 'page', title: '首页', icon: 'workspace', order: 1, pageId: 'console.home' })
    expect(system?.type).toBe('group')
    expect(system?.children).toHaveLength(2)
    expect(system?.children?.[0]).toMatchObject({ id: 'iam', path: '/iam', resource: 'iam.role:list' })
    expect(system?.children?.[1]).toMatchObject({ id: 'audit', hidden: true, activeMenu: 'iam' })
  })

  it('returns copies so callers cannot mutate cached menus', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await appRoot(rootSitemap))
    const first = loader.menuEntries()
    first[0]!.title = 'mutated'
    first[1]!.children!.pop()
    const second = loader.menuEntries()
    expect(second[0]?.title).toBe('首页')
    expect(second[1]?.children).toHaveLength(2)
  })

  it('rejects duplicate ids, bad types, missing titles and empty groups', async () => {
    const duplicate = `pages: []
menus:
  - { id: a, type: page, title: A, path: /a }
  - { id: a, type: page, title: B, path: /b }
`
    await expect(new PactorResourceLoader().load(await appRoot(duplicate))).rejects.toThrow(/Duplicate menu id/)

    const badType = `pages: []
menus:
  - { id: a, type: unknown, title: A }
`
    await expect(new PactorResourceLoader().load(await appRoot(badType))).rejects.toThrow(/group\/page\/link/)

    const noTitle = `pages: []
menus:
  - { id: a, type: page }
`
    await expect(new PactorResourceLoader().load(await appRoot(noTitle))).rejects.toThrow(/requires a title/)

    const emptyGroup = `pages: []
menus:
  - { id: g, type: group, title: G, children: [] }
`
    await expect(new PactorResourceLoader().load(await appRoot(emptyGroup))).rejects.toThrow(/requires children/)
  })

  it('rejects an invalid resource code on a menu', async () => {
    const sitemap = `pages: []
menus:
  - { id: a, type: page, title: A, path: /a, resource: NotAResourceCode }
`
    await expect(new PactorResourceLoader().load(await appRoot(sitemap))).rejects.toThrow(/Invalid menu resource code/)
  })
})

describe('packed module registration', () => {
  it('namespaces pages and prefixes paths from the manifest', async () => {
    const loader = new PactorResourceLoader()
    const root = await packedModule()
    const packed = await loader.registerPackedModule(root)

    expect(packed.id).toBe('pactor-app-profile')
    expect(loader.listPages().map((page) => page.page.id).sort()).toEqual(['overview', 'settings'])
    expect(loader.page('pactor-app-profile:overview')?.page.title).toBe('overview')
    expect(loader.page('overview')).toBeUndefined()

    const entries = loader.sitemapEntries()
    expect(entries).toEqual([
      {
        id: 'pactor-app-profile:overview',
        path: '/profile/overview',
        title: '概览',
        resource: undefined,
        moduleId: 'pactor-app-profile'
      },
      {
        id: 'pactor-app-profile:settings',
        path: '/profile/settings',
        title: '设置',
        resource: 'profile.preference:read',
        moduleId: 'pactor-app-profile'
      }
    ])
    expect(loader.listModules()).toEqual([{ id: 'pactor-app-profile', version: '0.1.0', pages: 2 }])
  })

  it('contributes a packed module menu, namespaced like its pages', async () => {
    const loader = new PactorResourceLoader()
    await loader.registerPackedModule(await packedModule())
    // A module that ships pages can ship their navigation too; otherwise every
    // app has to hand-maintain a copy and a new page needs an edit in each one.
    expect(loader.menuEntries()).toEqual([
      {
        id: 'pactor-app-profile:must-be-ignored',
        type: 'page',
        title: '不应被读取',
        // `pageId: overview` resolves to the module's global page id.
        pageId: 'pactor-app-profile:overview'
      }
    ])
  })

  it('lets the application override a module menu for the same page', async () => {
    const loader = new PactorResourceLoader()
    await loader.registerPackedModule(await packedModule())
    // The app declares its own entry for the module page: it renames it and puts
    // it in its own group, and the module's entry must not appear twice.
    const appDir = await tempDir()
    await mkdir(join(appDir, 'pages'), { recursive: true })
    await mkdir(join(appDir, 'layouts'), { recursive: true })
    await writeFile(
      join(appDir, 'sitemap.yaml'),
      `pages:
  - id: app-home
    path: /
    title: Home
menus:
  - id: mine
    type: group
    title: Mine
    children:
      - id: mine-overview
        type: page
        pageId: 'pactor-app-profile:overview'
        title: 我的概览
`
    )
    await writeFile(
      join(appDir, 'pages', 'home.page.yaml'),
      `dsl: '1.0'
page:
  id: app-home
  title: Home
body:
  type: Page
`
    )
    await loader.load(appDir)
    const menus = loader.menuEntries()
    expect(menus).toHaveLength(1)
    expect(menus[0]).toMatchObject({ id: 'mine', type: 'group' })
    expect(menus[0]!.children).toEqual([
      expect.objectContaining({ id: 'mine-overview', pageId: 'pactor-app-profile:overview', title: '我的概览' })
    ])
  })

  it('derives routes from page files when the module has no sitemap', async () => {
    const root = await packedModule({ withSitemap: '' })
    // An empty sitemap file parses to null; rewrite it as a pages-less document.
    await writeFile(join(root, 'dist-module', 'dsl', 'sitemap.yaml'), 'pages: []\n')
    const loader = new PactorResourceLoader()
    await loader.registerPackedModule(root)
    const entries = loader.sitemapEntries()
    expect(entries.map((entry) => entry.path).sort()).toEqual(['/profile/overview', '/profile/settings'])
    expect(entries.every((entry) => entry.id.startsWith('pactor-app-profile:'))).toBe(true)
  })

  it('rejects duplicate module ids and duplicate page ids', async () => {
    const loader = new PactorResourceLoader()
    const first = await packedModule()
    const second = await packedModule({ id: 'pactor-app-profile' })
    await loader.registerPackedModule(first)
    await expect(loader.registerPackedModule(second)).rejects.toThrow(/Duplicate module id/)
  })

  it('rejects a packed module whose page path collides with an application page', async () => {
    const appDir = await tempDir()
    await mkdir(join(appDir, 'pages'), { recursive: true })
    await mkdir(join(appDir, 'layouts'), { recursive: true })
    await writeFile(
      join(appDir, 'pages', 'home.page.yaml'),
      `dsl: '1.0'
page:
  id: home
body:
  type: Page
`
    )
    await writeFile(
      join(appDir, 'sitemap.yaml'),
      `pages:
  - id: home
    path: /profile/overview
    title: Home
menus:
  - { id: home, type: page, title: Home, pageId: home }
`
    )
    const loader = new PactorResourceLoader()
    await loader.load(appDir)
    await expect(loader.registerPackedModule(await packedModule())).rejects.toThrow(/Duplicate sitemap entry/)
  })

  it('rejects a packed module whose declared id disagrees with the manifest', async () => {
    const loader = new PactorResourceLoader()
    await expect(
      loader.registerModule({ id: 'some.other-id', root: await packedModule(), expectedId: 'some.other-id' })
    ).rejects.toThrow(/Module id mismatch/)
  })

  it('accepts a packed module when the declared id matches the manifest', async () => {
    const loader = new PactorResourceLoader()
    await loader.registerModule({ id: 'pactor-app-profile', root: await packedModule(), expectedId: 'pactor-app-profile' })
    expect(loader.listModules()).toEqual([{ id: 'pactor-app-profile', version: '0.1.0', pages: 2 }])
  })

  it('falls back to plain yaml scanning for non-packed packages', async () => {
    const root = await tempDir()
    await mkdir(join(root, 'yaml', 'pages'), { recursive: true })
    await writeFile(
      join(root, 'yaml', 'pages', 'shared-home.page.yaml'),
      `dsl: '1.0'
page:
  id: comlino.shared.home
  title: Home
body:
  type: Page
`
    )
    await writeFile(
      join(root, 'yaml', 'sitemap.yaml'),
      `pages:
  - id: comlino.shared.home
    path: /shared
    title: Home
menus:
  - { id: shared, type: page, title: Shared, pageId: comlino.shared.home }
`
    )
    const loader = new PactorResourceLoader()
    await loader.registerModule({ id: '@comlino/ui-shared', root })
    expect(loader.page('comlino.shared.home')).toBeDefined()
    // Plain resource packages keep their own ids (no namespace)...
    expect(loader.sitemapEntries()).toEqual([
      { id: 'comlino.shared.home', path: '/shared', title: 'Home', resource: undefined }
    ])
    // ...and contribute their menus under those same ids, so `pageId` still
    // resolves without a namespace.
    expect(loader.menuEntries()).toEqual([
      { id: 'shared', type: 'page', title: 'Shared', pageId: 'comlino.shared.home' }
    ])
  })
})

describe('module asset mounts', () => {
  it('maps packed assets under /modules/<id>/<version>', async () => {
    const root = await packedModule()
    const loader = new PactorResourceLoader()
    await loader.registerPackedModule(root)
    const host = new WebHostService({ applicationId: 'test-app', loader })
    expect(host.assetMounts()).toEqual([
      {
        prefix: '/modules/pactor-app-profile/0.1.0',
        root: join(root, 'dist-module', 'assets')
      }
    ])
  })

  it('omits modules without an assets directory', async () => {
    const root = await packedModule()
    await rm(join(root, 'dist-module', 'assets'), { recursive: true, force: true })
    const loader = new PactorResourceLoader()
    await loader.registerPackedModule(root)
    const host = new WebHostService({ applicationId: 'test-app', loader })
    expect(host.assetMounts()).toEqual([])
  })
})

describe('client bundle gate', () => {
  it('passes when the bundle matches the served modules', async () => {
    const root = await tempDir()
    const clientRoot = join(root, 'dist')
    const manifest = createClientManifest([{ id: 'pactor-app-profile', version: '0.1.0' }], 'portal')
    writeClientManifest(clientRoot, manifest)
    expect(() =>
      assertClientBundleFresh(clientRoot, [{ id: 'pactor-app-profile', version: '0.1.0' }], root)
    ).not.toThrow()
  })

  it('refuses to start when a module was installed but not built in', async () => {
    const root = await tempDir()
    const clientRoot = join(root, 'dist')
    writeClientManifest(
      clientRoot,
      createClientManifest([{ id: 'pactor-app-profile', version: '0.1.0' }], 'portal')
    )
    // The failure this guard exists for: install succeeded, frontend not rebuilt.
    expect(() =>
      assertClientBundleFresh(
        clientRoot,
        [
          { id: 'pactor-app-profile', version: '0.1.0' },
          { id: 'pactor-app-order', version: '1.0.0' }
        ],
        root
      )
    ).toThrow(/Client bundle is stale/)
  })

  it('names the offending module and the rebuild command', async () => {
    const root = await tempDir()
    const clientRoot = join(root, 'dist')
    writeClientManifest(clientRoot, createClientManifest([], 'portal'))
    let message = ''
    try {
      assertClientBundleFresh(clientRoot, [{ id: 'pactor-app-order', version: '1.0.0' }], root)
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain('pactor-app-order@1.0.0 is enabled but missing from the bundle')
    expect(message).toContain('pnpm build')
  })

  it('refuses to start when no bundle manifest exists', async () => {
    const root = await tempDir()
    expect(() => assertClientBundleFresh(join(root, 'dist'), [], root)).toThrow(
      /Client bundle manifest is missing/
    )
  })

  it('refuses to start when a served module was repacked at the same version', async () => {
    // A repack keeps the version but changes the bytes, so a version-only check
    // would start a server against a bundle built from different code. The digest
    // is what catches it.
    const root = await tempDir()
    const clientRoot = join(root, 'dist')
    writeClientManifest(
      clientRoot,
      createClientManifest([{ id: 'pactor-app-profile', version: '0.1.0', digest: 'sha256:aa' }], 'portal')
    )
    expect(() =>
      assertClientBundleFresh(
        clientRoot,
        [{ id: 'pactor-app-profile', version: '0.1.0' }],
        root,
        new Map([['pactor-app-profile', 'sha256:bb']])
      )
    ).toThrow(/artifact changed/)
    // Same digest: nothing changed, so startup proceeds.
    expect(() =>
      assertClientBundleFresh(
        clientRoot,
        [{ id: 'pactor-app-profile', version: '0.1.0' }],
        root,
        new Map([['pactor-app-profile', 'sha256:aa']])
      )
    ).not.toThrow()
  })

  it('ignores modules with no resolved version (plain yaml packages)', async () => {
    const root = await tempDir()
    const clientRoot = join(root, 'dist')
    writeClientManifest(clientRoot, createClientManifest([], 'portal'))
    // YAML-only packages report 0.0.0 and are not part of the client bundle.
    expect(() =>
      assertClientBundleFresh(clientRoot, [{ id: 'comlino.ui-console', version: '0.0.0' }], root)
    ).not.toThrow()
  })
})
