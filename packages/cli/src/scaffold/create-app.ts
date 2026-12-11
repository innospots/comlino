import { existsSync } from 'node:fs'
import { mkdir,readdir } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { CliError,type CommandContext,emit,write,CLI_VERSION } from '../shared/command-context.js'
import { requireSlug } from './name.js'

export const CLI_PACKAGE_VERSION = `^${CLI_VERSION}`

const APP_TEMPLATE = (realm: 'admin' | 'portal', preset: 'admin' | 'portal' | 'console' | 'service' | 'minimal', name: string) => {
  const importLine =
    preset === 'admin'
      ? "import { createAdminPreset } from '@comlino/admin'\nimport { loadPackageResourceCatalogs } from '@comlino/extensions'"
      : preset === 'portal' || preset === 'console'
        ? "import { createPortalPreset } from '@comlino/portal'\nimport { loadPackageResourceCatalogs } from '@comlino/extensions'"
        : ''
  const hasPreset = preset === 'admin' || preset === 'portal' || preset === 'console'
  const presetSetup =
    preset === 'admin'
      ? `const { catalogs: resourceCatalogs } = await loadPackageResourceCatalogs({ root, includeDependencies: true })\nconst preset = createAdminPreset({ applicationId: '${name}', listen: true, resourceCatalogs })`
      : preset === 'portal' || preset === 'console'
        ? `const { catalogs: resourceCatalogs } = await loadPackageResourceCatalogs({ root, includeDependencies: true })\nconst preset = createPortalPreset({ applicationId: '${name}', listen: true, resourceCatalogs })`
        : ''
  const application = hasPreset
    ? `const app = await bootstrapApplication({
  root,
  target: '${realm}',
  sources: [preset.source],
  components: preset.components,
  core: {
    database: { createSchema: !production, entities: preset.entities as unknown as Function[] },
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: '${realm.toUpperCase()}_AUTH_KEY'
    }
  }
})`
    : `const app = await bootstrapApplication({
  root,
  target: '${realm}',
  components: [{ id: 'app.hello', apply: () => undefined }],
  core: {
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: '${realm.toUpperCase()}_AUTH_KEY'
    }
  }
})`
  return `import { fileURLToPath } from 'node:url'
import { bootstrapApplication } from '@comlino/core'
${importLine}
const root = fileURLToPath(new URL('../..', import.meta.url))
${presetSetup}
const production = process.env.NODE_ENV === 'production' || process.env.COMLINO_PROFILE === 'prod'
${application}
const shutdown = async () => { await app.stop(); process.exit(0) }
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
console.log('${name} ${realm} ready')
`
}

function configFor(name: string, realm: 'admin' | 'portal', port: number, preset: string, profile: string): string {
  const database = ['minimal', 'service'].includes(preset)
    ? ''
    : `database:
  driver: sqlite
  connection:
    filename: \${APP_DATA_DIR}/application.db
  options:
    journalMode: WAL
    busyTimeoutMs: 5000
`
  const production = profile === 'prod'
  const web = ['minimal', 'service'].includes(preset)
    ? ''
    : `web:
  enabled: true
  mode: ${production ? 'production' : 'development'}
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  hmr: ${production ? 'false' : 'true'}
  modules: ${JSON.stringify(realm === 'admin' ? ['@comlino/ui-admin', '@comlino/ui-shared'] : ['@comlino/ui-portal', '@comlino/ui-shared'])}
`
  const out = `schemaVersion: '1.0'
application:
  id: ${name}
  realm: ${realm}
  profile: ${profile}
  defaultLocale: zh-CN
  timezone: UTC
server:
  host: 127.0.0.1
  port: ${port}
  cors:
    enabled: false
    origins: []
    credentials: false
  trustedProxies: []
${database}${web}logging:
  level: debug
  format: json
security:
  defaultPolicy: deny
  requireAccessDeclaration: true
  csrf: true
  cookie: {secure: ${production}, httpOnly: true, sameSite: lax}
  keyProvider: {type: environment, reference: COMLINO_MASTER_KEY}
  authKeyRef: ${realm.toUpperCase()}_AUTH_KEY
  masking: true
extensionsFile: ../../config/extensions.yaml
lockFile: ../../config/extensions.lock.yaml
`
  return out
}

/** Create a project from a preset and write config/runtime shells. */
export async function createApp(context: CommandContext): Promise<void> {
  const name = String(context.name ?? '').trim()
  if (!name) throw new CliError('Application name is required', 2)
  const preset = (context.preset as string) ?? 'minimal'
  if (!['minimal', 'service', 'console', 'portal', 'admin-portal'].includes(preset)) {
    throw new CliError(`Unknown preset: ${preset}`, 2)
  }
  const appId = requireSlug(name, 'application name')
  const root = context.dir ? resolve(context.cwd, context.dir as string) : resolve(context.cwd, appId)
  if (existsSync(root)) {
    const entries = await readdir(root)
    if (entries.length > 0) throw new CliError(`Target directory is not empty: ${root}`, 2)
  }
  await mkdir(root, { recursive: true })
  const needsAdmin = preset === 'admin-portal'
  const needsPortal = ['portal', 'admin-portal'].includes(preset) || preset === 'console'
  const needsWeb = needsPortal || needsAdmin
  const apps: Array<{ realm: 'admin' | 'portal'; port: number }> = []
  if (needsAdmin) apps.push({ realm: 'admin', port: 8081 })
  if (needsPortal || apps.length === 0) apps.push({ realm: 'portal', port: needsAdmin ? 8082 : 8080 })
  await write(
    join(root, 'package.json'),
    `${JSON.stringify({
      name: appId,
      version: '0.1.0',
      private: true,
      type: 'module',
      scripts: {
        dev: 'comlino dev',
        build: 'comlino build',
        check: 'comlino check',
        test: 'vitest run'
      },
      dependencies: {
        '@comlino/core': CLI_PACKAGE_VERSION,
        ...(needsAdmin ? {
          '@comlino/admin': CLI_PACKAGE_VERSION,
          '@comlino/ui-admin': CLI_PACKAGE_VERSION
        } : {}),
        ...(needsPortal ? {
          '@comlino/portal': CLI_PACKAGE_VERSION,
          '@comlino/ui-portal': CLI_PACKAGE_VERSION
        } : {}),
        ...(needsWeb ? {
          '@comlino/extensions': CLI_PACKAGE_VERSION,
          '@comlino/ui-shared': CLI_PACKAGE_VERSION
        } : {})
      },
      devDependencies: { '@comlino/cli': CLI_PACKAGE_VERSION, tsx: '^4.20.0', typescript: '^5.9.2', vitest: '^3.2.4' }
    }, null, 2)}\n`
  )
  await write(join(root, 'pnpm-workspace.yaml'), `packages:\n  - apps/*\n  - modules/*\n`)
  await write(
    join(root, 'config', 'extensions.yaml'),
    `schemaVersion: '1.0'\nextensions: {}\n`
  )
  await write(
    join(root, 'config', 'extensions.lock.yaml'),
    `schemaVersion: '1.0'\nrevision: initial\nextensions: []\n`
  )
  await write(join(root, '.env.example'), `COMLINO_MASTER_KEY=replace-with-base64-32-bytes\nADMIN_AUTH_KEY=replace-with-base64-32-bytes\nPORTAL_AUTH_KEY=replace-with-base64-32-bytes\n`)
  await write(join(root, '.gitignore'), `node_modules/\ndist/\ndata/\nextensions/\n.env\n`)
  for (const app of apps) {
    const appDir = join(root, 'apps', app.realm)
    const presetForApp = preset === 'admin-portal' ? (app.realm === 'admin' ? 'admin' : 'portal') : preset === 'console' ? 'console' : preset === 'service' ? 'service' : preset === 'minimal' ? 'minimal' : 'portal'
    await write(join(appDir, 'package.json'), `${JSON.stringify({ name: `${appId}-${app.realm}`, version: '0.1.0', private: true, type: 'module' }, null, 2)}\n`)
    await write(join(appDir, 'src', 'server', 'main.ts'), APP_TEMPLATE(app.realm, presetForApp as Parameters<typeof APP_TEMPLATE>[1], appId))
    const profile = context.profile || 'dev'
    await write(join(appDir, 'config', `application.${profile}.yaml`), configFor(appId, app.realm, app.port, preset, profile))
    await write(join(appDir, 'config', 'application.prod.yaml'), configFor(appId, app.realm, app.port, preset, 'prod'))
    if (needsWeb) {
      await write(join(appDir, 'src', 'server', 'yaml', 'pages', 'home.page.yaml'), homePage(`${appId}-home`))
      await write(join(appDir, 'src', 'server', 'yaml', 'sitemap.yaml'), `pages:\n  - id: ${appId}-home\n    path: /\n    title: Home\n`)
      await write(join(appDir, 'index.html'), `<!doctype html><html><body><div id="root"></div><script type="module" src="/src/web/main.ts"></script></body></html>\n`)
      await write(join(appDir, 'src', 'web', 'main.ts'), `// Pactor client entry; generated modules are imported at build time.\n`)
      await write(join(appDir, 'public', '.gitkeep'), '')
    }
  }
  await write(join(root, 'README.md'), `# ${name}\n\nGenerated by Comlino. Run \`pnpm install && pnpm dev\` after configuring \`.env\`.\n`)
  await emit(context, { created: root, apps: apps.map((app) => app.realm) }, `Created ${name} at ${root}`)
}

export function homePage(id: string): string {
  return `dsl: '1.0'
page:
  id: ${id}
  title: Home
body:
  type: Page
  children:
    - type: PageHeader
      props:
        title: Home
        description: Comlino application home.
    - type: Card
      children:
        - type: Text
          props:
            text: Replace this page with the feature entry for your application.
`
}
