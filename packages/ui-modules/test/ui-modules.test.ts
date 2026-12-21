import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Realm } from '@comlino/base'
import { afterEach, describe, expect, it } from 'vitest'
import { ArtifactStore, ExtensionInstaller } from '@comlino/extensions'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import {
  mergeModuleExtensions,
  CSRF_COOKIE,
  CSRF_HEADER,
  DEFAULT_COOKIE_NAMES,
  PROJECT_COOKIE,
  SCOPE_ENDPOINT,
  TENANT_COOKIE,
  WORKSPACE_COOKIE,
  configureCookieNames,
  getCookieNames,
  loadRuntimeCookieNames,
  readCookie,
  readCsrfToken,
  switchScope,
  withCsrfHeader
} from '@comlino/ui-modules'
import { discoverFrontendModules, ModuleDiscoveryError } from '@comlino/ui-modules/discover'
import {
  comlinoModules,
  generateModulesCode,
  readConfiguredModules,
  VIRTUAL_MODULE_ID
} from '@comlino/ui-modules/vite'
import {
  DEFAULT_ADMIN_LAYOUT_NAME,
  defaultAdminLayout,
  defaultAdminLayoutYaml
} from '@comlino/ui-modules/layout'
import {
  describeMismatch,
  diffModules,
  fingerprintModules,
  readClientManifest
} from '@comlino/core/installed'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-uimod-'))
  dirs.push(dir)
  return dir
}

/**
 * Create a minimal application root: package.json + node_modules/<name> holding
 * a packed module. Returns the app root.
 *
 * `moduleRoot` is realpath-resolved because discovery returns real paths: pnpm
 * and npm link workspace packages as symlinks, and the server resource loader
 * rejects symlinked roots, so the resolvers normalize them. On macOS `tmpdir()`
 * lives under `/var`, a symlink to `/private/var`, so the two would differ.
 */
async function appWithModule(
  name: string,
  options: { id?: string; version?: string; styles?: boolean; yamlOnly?: boolean; unbuilt?: boolean } = {}
): Promise<{ root: string; moduleRoot: string }> {
  const root = await tempDir()
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0', type: 'module' }))
  const moduleRoot = join(root, 'node_modules', name)
  await mkdir(join(moduleRoot, 'dist-module'), { recursive: true })
  await writeFile(
    join(moduleRoot, 'package.json'),
    JSON.stringify({
      name,
      version: options.version ?? '0.1.0',
      type: 'module',
      ...(options.yamlOnly
        ? {}
        : {
            exports: {
              './manifest': './dist-module/manifest.json',
              './client': './dist-module/client/index.js',
              ...(options.styles === false ? {} : { './styles.css': './dist-module/client/index.css' })
            }
          })
    })
  )
  if (!options.yamlOnly) {
    await writeFile(
      join(moduleRoot, 'dist-module', 'manifest.json'),
      JSON.stringify({
        schemaVersion: '1',
        id: options.id ?? name,
        name,
        version: options.version ?? '0.1.0',
        basePath: `/${name}`,
        sitemap: 'dsl/sitemap.yaml',
        dslRoot: 'dsl',
        assetsRoot: 'assets'
      })
    )
    // A real build emits the client entry, so the fixture must too: discovery
    // verifies the declared export exists on disk, not just in package.json.
    // `unbuilt` simulates a freshly installed module whose sources are present
    // but `pactor module build` has not run yet.
    if (options.unbuilt !== true) {
      await mkdir(join(moduleRoot, 'dist-module', 'client'), { recursive: true })
      await writeFile(join(moduleRoot, 'dist-module', 'client', 'index.js'), 'export const extensions = {}\n')
      if (options.styles !== false) {
        await writeFile(join(moduleRoot, 'dist-module', 'client', 'index.css'), '.x{}\n')
      }
    }
  }
  return { root, moduleRoot: await realpath(moduleRoot) }
}

describe('module extension merging', () => {
  it('merges components, actions and messages across modules', () => {
    const merged = mergeModuleExtensions(
      {
        'mod.a': { components: { Card: 'A-Card' }, actions: { save: 'A-save' }, messages: { 'zh-CN': { hi: '嗨' } } },
        'mod.b': { components: { Table: 'B-Table' }, messages: { 'zh-CN': { bye: '再见' }, 'en-US': { bye: 'bye' } } }
      },
      { onConflict: () => undefined }
    )
    expect(merged.components).toEqual({ Card: 'A-Card', Table: 'B-Table' })
    expect(merged.actions).toEqual({ save: 'A-save' })
    expect(merged.messages['zh-CN']).toEqual({ hi: '嗨', bye: '再见' })
    expect(merged.messages['en-US']).toEqual({ bye: 'bye' })
    expect(merged.conflicts).toEqual([])
  })

  it('reports conflicts and lets the later module win', () => {
    const reported: string[] = []
    const merged = mergeModuleExtensions(
      {
        'mod.a': { components: { Card: 'A' }, messages: { 'zh-CN': { hi: 'A' } } },
        'mod.b': { components: { Card: 'B' }, messages: { 'zh-CN': { hi: 'B' } } }
      },
      { onConflict: (message) => reported.push(message) }
    )
    expect(merged.components.Card).toBe('B')
    expect(merged.messages['zh-CN']?.hi).toBe('B')
    expect(merged.conflicts).toHaveLength(2)
    expect(reported).toEqual(merged.conflicts)
    expect(reported[0]).toContain('mod.b')
  })

  it('warns on console by default so a shadowed component is visible', () => {
    const warnings: string[] = []
    const original = console.warn
    console.warn = (message: string) => warnings.push(String(message))
    try {
      mergeModuleExtensions({ a: { components: { X: 1 } }, b: { components: { X: 2 } } })
    } finally {
      console.warn = original
    }
    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('component "X"')
  })

  it('returns empty maps for modules without a client surface', () => {
    const merged = mergeModuleExtensions({ a: {}, b: { components: {} } }, { onConflict: () => undefined })
    expect(merged).toEqual({ components: {}, actions: {}, messages: {}, conflicts: [] })
  })
})

describe('configured module reading', () => {
  it('reads the inline list form', async () => {
    const root = await tempDir()
    await mkdir(join(root, 'config'), { recursive: true })
    await writeFile(
      join(root, 'config', 'application.dev.yaml'),
      `schemaVersion: '1.0'
web:
  enabled: true
  modules: ["@comlino/ui-portal", '@comlino/ui-shared']
`
    )
    expect(readConfiguredModules(root)).toEqual(['@comlino/ui-portal', '@comlino/ui-shared'])
  })

  it('reads the block list form', async () => {
    const root = await tempDir()
    await mkdir(join(root, 'config'), { recursive: true })
    await writeFile(
      join(root, 'config', 'application.dev.yaml'),
      `schemaVersion: '1.0'
web:
  enabled: true
  modules:
    - profile-ui
    - order-ui
logging:
  level: info
`
    )
    expect(readConfiguredModules(root)).toEqual(['profile-ui', 'order-ui'])
  })

  it('returns an empty list when no config exists', async () => {
    expect(readConfiguredModules(await tempDir())).toEqual([])
  })
})

describe('module discovery', () => {
  it('resolves a packed module from config.web.modules', async () => {
    const { root, moduleRoot } = await appWithModule('profile-ui', { id: 'pactor-app-profile' })
    const modules = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['profile-ui'],
      skipExtensions: true
    })
    expect(modules).toEqual([
      {
        id: 'pactor-app-profile',
        version: '0.1.0',
        packageName: 'profile-ui',
        moduleRoot,
        clientSpecifier: 'profile-ui/client',
        styleSpecifier: 'profile-ui/styles.css',
        source: 'config'
      }
    ])
  })

  it('omits the style specifier when the package does not export styles', async () => {
    const { root } = await appWithModule('plain-ui', { styles: false })
    const [module] = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['plain-ui'],
      skipExtensions: true
    })
    expect(module?.styleSpecifier).toBeUndefined()
    expect(module?.id).toBe('plain-ui')
  })

  it('fails when a config-declared module is not installed', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    await expect(
      discoverFrontendModules({ root, target: 'portal', modules: ['missing-ui'], skipExtensions: true })
    ).rejects.toThrow(ModuleDiscoveryError)
  })

  it('skips YAML-only packages with a warning instead of failing', async () => {
    const { root } = await appWithModule('yaml-only', { yamlOnly: true })
    const warnings: string[] = []
    const modules = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['yaml-only'],
      skipExtensions: true,
      onWarning: (message) => warnings.push(message)
    })
    expect(modules).toEqual([])
    expect(warnings[0]).toMatch(/no "\.\/client" export/)
  })

  it('sorts by module id for deterministic builds', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    for (const [name, id] of [['zeta-ui', 'mod-zeta'], ['alpha-ui', 'mod-alpha']] as const) {
      const moduleRoot = join(root, 'node_modules', name)
      await mkdir(join(moduleRoot, 'dist-module'), { recursive: true })
      await writeFile(
        join(moduleRoot, 'package.json'),
        JSON.stringify({ name, version: '0.1.0', exports: { './client': './dist-module/client/index.js' } })
      )
      await writeFile(
        join(moduleRoot, 'dist-module', 'manifest.json'),
        JSON.stringify({ schemaVersion: '1', id, version: '0.1.0', basePath: `/${name}` })
      )
      // Discovery requires the declared client entry to exist on disk.
      await mkdir(join(moduleRoot, 'dist-module', 'client'), { recursive: true })
      await writeFile(join(moduleRoot, 'dist-module', 'client', 'index.js'), 'export const extensions = {}\n')
    }
    const modules = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['zeta-ui', 'alpha-ui'],
      skipExtensions: true
    })
    expect(modules.map((module) => module.id)).toEqual(['mod-alpha', 'mod-zeta'])
  })

  it('fails with an actionable message when the module is declared but not built', async () => {
    // A freshly installed module ships sources only: `exports['./client']` points
    // at a file `pactor module build` has not produced yet. Importing it would fail
    // inside the bundler with an opaque "failed to resolve import"; discovery must
    // name the module instead.
    const { root } = await appWithModule('unbuilt-ui', { id: 'mod-unbuilt', unbuilt: true })
    await expect(
      discoverFrontendModules({ root, target: 'portal', modules: ['unbuilt-ui'], skipExtensions: true })
    ).rejects.toThrow(/module "unbuilt-ui" is not built/)
  })

  it('reports a module declared twice only once', async () => {
    const { root } = await appWithModule('dup-ui', { id: 'dup.module' })
    const warnings: string[] = []
    const modules = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['dup-ui'],
      overrides: [{ package: 'dup-ui' }],
      skipExtensions: true,
      onWarning: (message) => warnings.push(message)
    })
    expect(modules).toHaveLength(1)
    expect(warnings.join()).toMatch(/declared more than once/)
  })
})

describe('extension module discovery', () => {
  /** Install an extension whose manifest declares one frontend module. */
  async function installExtension(
    root: string,
    manifestFrontend: { package?: string; path?: string; targets?: string[] },
    options: { enable?: boolean; moduleId?: string } = {}
  ): Promise<void> {
    const source = join(root, 'ext-source')
    await mkdir(join(source, 'dist'), { recursive: true })
    const moduleId = options.moduleId ?? 'pactor-app-profile'
    if (manifestFrontend.path) {
      const moduleRoot = join(source, manifestFrontend.path.replace(/^\.\//, ''))
      await mkdir(join(moduleRoot, 'dist-module', 'client'), { recursive: true })
      await writeFile(
        join(moduleRoot, 'package.json'),
        JSON.stringify({
          name: moduleId,
          version: '2.3.4',
          exports: { './client': './dist-module/client/index.js', './styles.css': './dist-module/client/index.css' }
        })
      )
      await writeFile(
        join(moduleRoot, 'dist-module', 'manifest.json'),
        JSON.stringify({ schemaVersion: '1', id: moduleId, version: '2.3.4', basePath: '/profile' })
      )
    }
    await writeFile(
      join(source, 'extension.yaml'),
      stringifyYaml({
        schemaVersion: '1.0',
        id: 'example.profile',
        name: 'Profile',
        version: '0.1.0',
        publisher: 'example',
        license: 'MIT',
        category: 'ui',
        targets: ['portal'],
        compatibility: { comlino: '^1.0.0', databases: ['sqlite'] },
        dependencies: { extensions: {}, optionalExtensions: {} },
        frontend: {
          modules: [
            {
              id: moduleId,
              ...(manifestFrontend.package !== undefined ? { package: manifestFrontend.package } : {}),
              ...(manifestFrontend.path !== undefined ? { path: manifestFrontend.path } : {}),
              targets: (manifestFrontend.targets ?? ['portal']) as Realm[]
            }
          ]
        },
        lifecycle: { activation: 'restart', preserveData: true }
      })
    )
    await writeFile(
      join(source, 'package.json'),
      JSON.stringify({ name: 'example.profile', version: '0.1.0', type: 'module' })
    )
    const store = new ArtifactStore(join(root, 'extensions'), { allowUnsigned: true })
    const installer = new ExtensionInstaller({
      store,
      desiredPath: join(root, 'config', 'extensions.yaml'),
      lockPath: join(root, 'config', 'extensions.lock.yaml'),
      framework: { comlino: '1.0.0', cordis: '4.0.0', database: 'sqlite', target: 'portal' }
    })
    const installed = await installer.installDirectory(source)
    if (options.enable !== false) {
      await installer.enable({
        id: installed.artifact.id,
        version: installed.artifact.version,
        targets: { portal: true }
      })
    }
  }

  it('bundles a package-referenced module from an enabled extension', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    // Package modules resolve through node_modules, like config entries.
    const moduleRoot = join(root, 'node_modules', 'profile-client')
    await mkdir(join(moduleRoot, 'dist-module'), { recursive: true })
    await writeFile(
      join(moduleRoot, 'package.json'),
      JSON.stringify({ name: 'profile-client', version: '0.9.0', exports: { './client': './dist-module/client/index.js' } })
    )
    await writeFile(
      join(moduleRoot, 'dist-module', 'manifest.json'),
      JSON.stringify({ schemaVersion: '1', id: 'pactor-app-profile', version: '0.9.0', basePath: '/profile' })
    )
    await mkdir(join(moduleRoot, 'dist-module', 'client'), { recursive: true })
    await writeFile(join(moduleRoot, 'dist-module', 'client', 'index.js'), 'export const extensions = {}\n')
    await installExtension(root, { package: 'profile-client' })

    const modules = await discoverFrontendModules({ root, target: 'portal', modules: [] })
    expect(modules).toHaveLength(1)
    expect(modules[0]).toMatchObject({
      id: 'pactor-app-profile',
      packageName: 'profile-client',
      clientSpecifier: 'profile-client/client',
      source: 'extension'
    })
  })

  it('keeps the artifact digest when the config and an extension name the same module', async () => {
    // The application config declares the package (so the bundle gets its client
    // code) and the extension declares it too (which is what ties it to an
    // artifact). Only the extension entry carries a digest, and the digest is what
    // detects a repack that kept the version — so the duplicate must not win with
    // the digest-less config entry.
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    const moduleRoot = join(root, 'node_modules', 'profile-client')
    await mkdir(join(moduleRoot, 'dist-module', 'client'), { recursive: true })
    await writeFile(
      join(moduleRoot, 'package.json'),
      JSON.stringify({ name: 'profile-client', version: '0.9.0', exports: { './client': './dist-module/client/index.js' } })
    )
    await writeFile(
      join(moduleRoot, 'dist-module', 'manifest.json'),
      JSON.stringify({ schemaVersion: '1', id: 'pactor-app-profile', version: '0.9.0', basePath: '/profile' })
    )
    await writeFile(join(moduleRoot, 'dist-module', 'client', 'index.js'), 'export const extensions = {}\n')
    await installExtension(root, { package: 'profile-client' })

    const modules = await discoverFrontendModules({
      root,
      target: 'portal',
      modules: ['profile-client']
    })
    expect(modules).toHaveLength(1)
    expect(modules[0]?.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
  })

  it('bundles a path-referenced module from inside the artifact', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    await installExtension(root, { path: './module' })

    const modules = await discoverFrontendModules({ root, target: 'portal', modules: [] })
    expect(modules).toHaveLength(1)
    const [module] = modules
    expect(module?.id).toBe('pactor-app-profile')
    // Imported by absolute path: the module ships inside the artifact, so it is
    // not resolvable through the application's node_modules.
    expect(module?.clientSpecifier).toMatch(/extensions\/example\.profile\/0\.1\.0\/.*dist-module\/client\/index\.js$/)
    expect(module?.styleSpecifier).toMatch(/index\.css$/)
  })

  it('ignores modules of a disabled extension', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    await installExtension(root, { path: './module' }, { enable: false })
    const modules = await discoverFrontendModules({ root, target: 'portal', modules: [] })
    expect(modules).toEqual([])
  })

  it('ignores modules not targeting the requested realm', async () => {
    const root = await tempDir()
    await writeFile(join(root, 'package.json'), JSON.stringify({ name: 'app', version: '1.0.0' }))
    await installExtension(root, { path: './module', targets: ['portal'] })
    const modules = await discoverFrontendModules({ root, target: 'admin', modules: [] })
    expect(modules).toEqual([])
  })
})

describe('generated virtual module', () => {
  it('emits static imports and a stable id table', () => {
    const { code, modules } = generateModulesCode([
      {
        id: 'pactor-app-profile',
        version: '0.1.0',
        packageName: 'profile-ui',
        moduleRoot: '/x',
        clientSpecifier: 'profile-ui/client',
        styleSpecifier: 'profile-ui/styles.css',
        source: 'config'
      },
      {
        id: 'pactor-app-order',
        version: '0.2.0',
        packageName: 'order-ui',
        moduleRoot: '/y',
        clientSpecifier: 'order-ui/client',
        source: 'config'
      }
    ])
    expect(modules).toHaveLength(2)
    expect(code).toContain('import "profile-ui/styles.css"')
    expect(code).toContain('import { extensions as ext_0 } from "profile-ui/client"')
    expect(code).toContain('import { extensions as ext_1 } from "order-ui/client"')
    expect(code).toContain('"pactor-app-profile": ext_0')
    expect(code).toContain('"pactor-app-order": ext_1')
    // No dynamic import and no remote URL: the bundle is fully static.
    expect(code).not.toContain('import(')
    expect(code).not.toMatch(/https?:\/\//)
  })

  it('emits an empty table for no modules', () => {
    const { code } = generateModulesCode([])
    expect(code).toContain('export const moduleExtensions = {}')
    expect(code).not.toContain('import { extensions')
  })
})

describe('vite plugin', () => {
  it('resolves and loads the virtual module', async () => {
    const { root } = await appWithModule('profile-ui', { id: 'pactor-app-profile' })
    const plugin = comlinoModules({ root, modules: ['profile-ui'], skipExtensions: true, target: 'portal' })
    expect(plugin.resolveId?.(VIRTUAL_MODULE_ID)).toBe('\0virtual:comlino-modules')
    expect(plugin.resolveId?.('other')).toBeUndefined()
    const code = await plugin.load?.('\0virtual:comlino-modules')
    expect(code).toContain('"pactor-app-profile": ext_0')
    expect(await plugin.load?.('\0other')).toBeUndefined()
  })

  it('reads modules from application config when not given', async () => {
    const { root } = await appWithModule('profile-ui', { id: 'pactor-app-profile' })
    await mkdir(join(root, 'config'), { recursive: true })
    await writeFile(
      join(root, 'config', 'application.dev.yaml'),
      `web:\n  modules: ["profile-ui"]\n`
    )
    const plugin = comlinoModules({ root, skipExtensions: true, target: 'portal' })
    const code = await plugin.load?.('\0virtual:comlino-modules')
    expect(code).toContain('"pactor-app-profile": ext_0')
  })

  it('falls back to the Vite root from configResolved', async () => {
    const { root } = await appWithModule('profile-ui', { id: 'pactor-app-profile' })
    const plugin = comlinoModules({ modules: ['profile-ui'], skipExtensions: true, target: 'portal' })
    plugin.configResolved?.({ root, command: 'build', build: { outDir: 'dist' } })
    const code = await plugin.load?.('\0virtual:comlino-modules')
    expect(code).toContain('profile-ui/client')
  })

  it('writes a bundle manifest after a real build, never during dev', async () => {
    const { root } = await appWithModule('profile-ui', { id: 'pactor-app-profile' })
    const built = comlinoModules({ modules: ['profile-ui'], skipExtensions: true, target: 'portal' })
    built.configResolved?.({ root, command: 'build', build: { outDir: 'dist' } })
    built.buildStart?.()
    await built.load?.('\0virtual:comlino-modules')
    built.closeBundle?.()
    const manifest = readClientManifest(join(root, 'dist'))
    expect(manifest?.modules.map((module) => module.id)).toEqual(['pactor-app-profile'])
    expect(manifest?.target).toBe('portal')

    // Dev mode imports modules live: a manifest there would go stale silently.
    const dev = comlinoModules({ modules: ['profile-ui'], skipExtensions: true, target: 'portal' })
    dev.configResolved?.({ root, command: 'serve', build: { outDir: 'dist-dev' } })
    dev.buildStart?.()
    await dev.load?.('\0virtual:comlino-modules')
    dev.closeBundle?.()
    expect(readClientManifest(join(root, 'dist-dev'))).toBeUndefined()
  })
})

describe('bundle fingerprint', () => {
  it('is stable regardless of module order', () => {
    const a = fingerprintModules([
      { id: 'mod.b', version: '1.0.0' },
      { id: 'mod.a', version: '2.0.0' }
    ])
    const b = fingerprintModules([
      { id: 'mod.a', version: '2.0.0' },
      { id: 'mod.b', version: '1.0.0' }
    ])
    expect(a).toBe(b)
    expect(a).toMatch(/^sha256:[0-9a-f]{64}$/)
  })

  it('changes when a version or digest changes', () => {
    const base = fingerprintModules([{ id: 'mod.a', version: '1.0.0', digest: 'sha256:aa' }])
    expect(fingerprintModules([{ id: 'mod.a', version: '1.0.1', digest: 'sha256:aa' }])).not.toBe(base)
    // A repack keeps the version but changes the digest: still a different build.
    expect(fingerprintModules([{ id: 'mod.a', version: '1.0.0', digest: 'sha256:bb' }])).not.toBe(base)
  })

  it('reports added, removed, version and digest differences', () => {
    const built = [
      { id: 'mod.a', version: '1.0.0', digest: 'sha256:aa' },
      { id: 'mod.removed', version: '1.0.0' }
    ]
    const enabled = [
      { id: 'mod.a', version: '1.0.0', digest: 'sha256:aa' },
      { id: 'mod.added', version: '0.9.0' }
    ]
    const mismatches = diffModules(built, enabled)
    expect(mismatches).toEqual(
      expect.arrayContaining([
        { id: 'mod.added', kind: 'added', enabled: '0.9.0' },
        { id: 'mod.removed', kind: 'removed', built: '1.0.0' }
      ])
    )

    expect(diffModules([{ id: 'mod.a', version: '1.0.0' }], [{ id: 'mod.a', version: '2.0.0' }])).toEqual([
      { id: 'mod.a', kind: 'version', built: '1.0.0', enabled: '2.0.0' }
    ])
    expect(
      diffModules([{ id: 'mod.a', version: '1.0.0', digest: 'sha256:aa' }], [
        { id: 'mod.a', version: '1.0.0', digest: 'sha256:bb' }
      ])
    ).toEqual([{ id: 'mod.a', kind: 'digest', built: 'sha256:aa', enabled: 'sha256:bb' }])
  })

  it('produces an actionable message naming the rebuild command', () => {
    const message = describeMismatch(
      [{ id: 'pactor-app-profile', kind: 'added', enabled: '0.1.0' }],
      'pnpm --filter web build'
    )
    expect(message).toContain('Client bundle is stale')
    expect(message).toContain('pactor-app-profile@0.1.0 is enabled but missing from the bundle')
    expect(message).toContain('pnpm --filter web build')
  })
})

describe('browser safety', () => {
  it('root entry never reaches a Node built-in through its import graph', async () => {
    // Client code imports the root entry; if that graph touched a filesystem API
    // the Vite build would fail. Walk the source import graph (not `dist/`, so
    // this runs before a build) and assert no Node built-in appears.
    const { readFile } = await import('node:fs/promises')
    const srcRoot = new URL('../src/', import.meta.url)
    const seen = new Set<string>()
    const visit = async (file: URL): Promise<void> => {
      if (seen.has(file.href)) return
      seen.add(file.href)
      const source = await readFile(file, 'utf8')
      // Comments may explain the constraint; strip them before scanning.
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(code).not.toMatch(/from\s+['"]node:/)
      expect(code).not.toMatch(/from\s+['"](?:fs|path|os|url|module|child_process)['"]/)
      expect(code).not.toMatch(/require\(/)
      for (const match of code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        const specifier = match[1]!
        // Source imports carry `.js` for NodeNext but resolve to `.ts`.
        const target = new URL(specifier.replace(/\.js$/, '.ts'), file)
        await visit(target)
      }
    }
    await visit(new URL('index.ts', srcRoot))
    expect(seen.size).toBeGreaterThan(0)
  })

  it('build-time subpaths do use Node APIs (they are not browser code)', async () => {
    const { readFile } = await import('node:fs/promises')
    const source = await readFile(new URL('../src/discover.ts', import.meta.url), 'utf8')
    expect(source).toMatch(/from ['"]node:fs['"]/)
  })
})

describe('default admin layout', () => {
  it('is a valid single-document layout DSL with a page outlet', () => {
    expect(DEFAULT_ADMIN_LAYOUT_NAME).toBe('admin')
    expect(defaultAdminLayout.dsl).toBe('1.0')
    const text = defaultAdminLayoutYaml()
    const parsed = parseYaml(text) as { dsl: string; body: { type: string } }
    expect(parsed.dsl).toBe('1.0')
    expect(parsed.body.type).toBe('Layout')
    expect(text).toContain('PageOutlet')
    expect(text).toContain('SitemapMenu')
    // Menus come from the session service, not from a hardcoded list.
    expect(text).toContain('${data.session.menus}')
  })
})

describe('CSRF client helper', () => {
  it('reads the token from the cookie header and ignores unrelated cookies', () => {
    expect(CSRF_COOKIE).toBe('comlino_csrf')
    expect(CSRF_HEADER).toBe('x-comlino-csrf')
    expect(readCsrfToken(`comlino_session=abc; ${CSRF_COOKIE}=tok123; other=1`)).toBe('tok123')
    expect(readCsrfToken('comlino_session=abc; other=1')).toBeUndefined()
    expect(readCsrfToken(`${CSRF_COOKIE}=`)).toBeUndefined()
    expect(readCsrfToken('')).toBeUndefined()
  })

  it('attaches the header without dropping caller-supplied headers', () => {
    const request = { url: '/api/iam/roles', headers: { 'x-comlino-tenant': 't1' } }
    const withToken = withCsrfHeader(request, `${CSRF_COOKIE}=tok`)
    expect(withToken.headers).toEqual({ 'x-comlino-tenant': 't1', [CSRF_HEADER]: 'tok' })

    // No token (unauthenticated call, or SSR): the request passes through as-is.
    const anonymous = withCsrfHeader(request, 'comlino_session=abc')
    expect(anonymous.headers).toEqual({ 'x-comlino-tenant': 't1' })
  })

  it('decodes a percent-encoded token and does not mutate the input', () => {
    const request: { headers: Record<string, string> } = { headers: { accept: 'application/json' } }
    const original = JSON.stringify(request)
    const result = withCsrfHeader(request, `${CSRF_COOKIE}=a%3Db`)
    expect(result.headers[CSRF_HEADER]).toBe('a=b')
    expect(JSON.stringify(request)).toBe(original)
  })

  it('uses configured cookie names and bootstraps them from runtime config', async () => {
    const originalFetch = globalThis.fetch
    try {
      expect(getCookieNames()).toEqual(DEFAULT_COOKIE_NAMES)
      configureCookieNames({ csrf: 'admin_csrf', tenant: 'admin_tenant' })
      expect(getCookieNames()).toEqual({
        ...DEFAULT_COOKIE_NAMES,
        csrf: 'admin_csrf',
        tenant: 'admin_tenant'
      })
      expect(readCsrfToken('admin_csrf=tok; comlino_csrf=stale')).toBe('tok')
      expect(withCsrfHeader({ headers: {} }, 'admin_csrf=tok').headers).toEqual({ [CSRF_HEADER]: 'tok' })
      // Explicit name still wins over the module-level configuration.
      expect(readCsrfToken('other=tok', 'other')).toBe('tok')

      globalThis.fetch = (async () => new Response(JSON.stringify({
        cookieNames: {
          session: 'app_session',
          csrf: 'app_csrf',
          tenant: 'app_tenant',
          workspace: 'app_workspace',
          project: 'app_project'
        }
      }), { status: 200 })) as unknown as typeof fetch
      expect(await loadRuntimeCookieNames()).toEqual({
        session: 'app_session',
        csrf: 'app_csrf',
        tenant: 'app_tenant',
        workspace: 'app_workspace',
        project: 'app_project'
      })
      expect(readCsrfToken('app_csrf=next; admin_csrf=old')).toBe('next')
    } finally {
      globalThis.fetch = originalFetch
      configureCookieNames()
    }
  })
})

describe('scope switching client helper', () => {
  it('reads one named cookie without confusing a longer name', () => {
    const header = `${TENANT_COOKIE}=t1; ${TENANT_COOKIE}_backup=x; ${PROJECT_COOKIE}=p1`
    expect(readCookie(TENANT_COOKIE, header)).toBe('t1')
    expect(readCookie(WORKSPACE_COOKIE, header)).toBeUndefined()
    expect(readCookie(PROJECT_COOKIE, header)).toBe('p1')
    expect(readCookie(TENANT_COOKIE, `${TENANT_COOKIE}=`)).toBeUndefined()
    expect(readCookie(TENANT_COOKIE, '')).toBeUndefined()
  })

  it('posts the selection with credentials and the CSRF header', async () => {
    let seen: { url: string; init: RequestInit } | undefined
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { scope: { type: 'tenant', tenantId: 't1' } } })
      } as unknown as Response
    }) as unknown as typeof fetch

    const result = await switchScope(
      { tenantId: 't1' },
      { fetch: fakeFetch, cookieHeader: `${CSRF_COOKIE}=tok` }
    )

    expect(result).toEqual({ ok: true, scope: { type: 'tenant', tenantId: 't1' } })
    expect(seen?.url).toBe(SCOPE_ENDPOINT)
    expect(seen?.init.method).toBe('POST')
    // The response writes cookies, so the request must be willing to receive them.
    expect(seen?.init.credentials).toBe('include')
    expect(JSON.parse(String(seen?.init.body))).toEqual({ tenantId: 't1' })
    expect((seen?.init.headers as Record<string, string>)[CSRF_HEADER]).toBe('tok')
  })

  it('reads a custom CSRF cookie name when switching scope', async () => {
    let headers: Record<string, string> | undefined
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      headers = init.headers as Record<string, string>
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true, data: { scope: { type: 'tenant', tenantId: 't1' } } })
      } as unknown as Response
    }) as unknown as typeof fetch
    try {
      configureCookieNames({ csrf: 'app_csrf' })
      await switchScope(
        { tenantId: 't1' },
        { fetch: fakeFetch, cookieHeader: 'app_csrf=custom-token; comlino_csrf=old' }
      )
      expect(headers?.[CSRF_HEADER]).toBe('custom-token')
    } finally {
      configureCookieNames()
    }
  })

  it('reports a refused selection instead of throwing', async () => {
    const refused = (async () =>
      ({
        ok: false,
        status: 404,
        json: async () => ({ success: false, code: 'NOT_FOUND', message: 'Not Found' })
      }) as unknown as Response) as unknown as typeof fetch
    // A shell bootstraps on this call; an anonymous visitor must fall back to
    // public pages rather than break the page.
    await expect(switchScope({ tenantId: 't1' }, { fetch: refused })).resolves.toMatchObject({
      ok: false,
      status: 404
    })

    const offline = (async () => {
      throw new Error('boom')
    }) as unknown as typeof fetch
    await expect(switchScope({ tenantId: 't1' }, { fetch: offline })).resolves.toMatchObject({
      ok: false,
      status: 0
    })
  })
})
