/**
 * CLI command implementations.
 *
 * Commands orchestrate existing packages: create/generate write templates,
 * db commands use Core/Extensions, and extension commands use the immutable
 * artifact lifecycle. No command starts a second framework runtime.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { stringify as stringifyYaml } from 'yaml'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { createOrm, DatabaseService } from '@comlino/core/database'
import { consoleEntities } from '@comlino/console'
import {
  ArtifactStore,
  ExtensionInstaller,
  ExtensionMigrationCoordinator,
  OperationLog,
  diagnoseExtension,
  packExtension,
  validateExtensionDirectory,
  type ExtensionPlan
} from '@comlino/extensions'
import { validateResourceRoot } from '@comlino/web'

/** CLI failure carrying the process exit code. */
export class CliError extends Error {
  constructor(message: string, readonly exitCode: number) {
    super(message)
    this.name = 'CliError'
  }
}

/** Normalized global + command-specific options passed to runCommand. */
export interface CommandContext {
  /** Explicit application/workspace root; otherwise discovered from cwd. */
  root?: string
  /** Emit machine-readable JSON on stdout. */
  json: boolean
  /** Configuration profile used by config/db/extension commands. */
  profile: string
  /** Invocation directory. */
  cwd: string
  [key: string]: unknown
}

/** Dispatch a parsed CLI command to its implementation. */
export async function runCommand(name: string, context: CommandContext): Promise<void> {
  switch (name) {
    case 'create':
      return createApp(context)
    case 'generate-extension':
      return generateExtension(context)
    case 'generate-domain':
      return generateDomain(context)
    case 'check':
      return checkProject(context)
    case 'doctor':
      return doctor(context)
    case 'test':
      return runTests(context)
    case 'dev':
      return dev(context)
    case 'build':
      return build(context)
    case 'start':
      return start(context)
    case 'db-status':
      return dbStatus(context)
    case 'db-plan':
      return dbPlan(context)
    case 'db-migrate':
      return dbMigrate(context)
    case 'db-generate':
      return dbGenerate(context)
    case 'db-seed':
      return dbSeed(context)
    case 'extension-install':
      return extensionInstall(context)
    case 'extension-validate':
      return extensionValidate(context)
    case 'extension-pack':
      return extensionPack(context)
    case 'extension-list':
      return extensionList(context)
    case 'extension-inspect':
      return extensionInspect(context)
    case 'extension-enable':
      return extensionEnable(context)
    case 'extension-disable':
      return extensionDisable(context)
    case 'extension-upgrade':
      return extensionUpgrade(context)
    case 'extension-uninstall':
      return extensionUninstall(context)
    case 'extension-plan':
      return extensionPlan(context)
    case 'extension-apply':
      return extensionApply(context)
    case 'extension-link':
      return extensionLink(context)
    default:
      throw new CliError(`Unknown command: ${name}`, 2)
  }
}

async function emit(context: CommandContext, value: unknown, text?: string): Promise<void> {
  if (context.json) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
  } else if (text) {
    process.stdout.write(`${text}\n`)
  } else {
    process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`)
  }
}

function findRoot(start: string): string {
  let current = resolve(start)
  let packageRoot: string | undefined
  while (true) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current
    if (!packageRoot && existsSync(join(current, 'package.json'))) packageRoot = current
    const parent = dirname(current)
    if (parent === current) {
      if (packageRoot) return packageRoot
      throw new CliError('Could not find a workspace root; pass --root <dir>', 2)
    }
    current = parent
  }
}

function rootOf(context: CommandContext): string {
  return context.root ? resolve(context.root) : findRoot(context.cwd)
}

function slug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function requireSlug(value: string, field = 'name'): string {
  const result = slug(value)
  if (!result) throw new CliError(`${field} must contain at least one letter or number`, 2)
  return result
}

function extensionId(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
  if (!clean) throw new CliError('Extension name must contain at least one letter or number', 2)
  const id = clean.includes('.') ? clean : `example.${clean}`
  const segments = id.split('.')
  if (segments.length < 2 || segments.some((segment) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(segment))) {
    throw new CliError(`Invalid extension id: ${id}`, 2)
  }
  return id
}

const CLI_VERSION = '0.1.0'
const CLI_PACKAGE_VERSION = `^${CLI_VERSION}`

const APP_TARGETS = ['admin', 'portal', 'all'] as const
const START_TARGETS = ['admin', 'portal', 'standalone'] as const
const EXTENSION_TARGETS = ['admin', 'portal', 'standalone'] as const
const TEST_DRIVERS = ['sqlite', 'mysql', 'postgresql'] as const
const DB_DIALECTS = TEST_DRIVERS

function assertOneOf(value: string | undefined, allowed: readonly string[], field: string, fallback: string): string {
  const resolved = value ?? fallback
  if (!allowed.includes(resolved)) throw new CliError(`Invalid ${field}: ${resolved}`, 2)
  return resolved
}

async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, { mode: 0o600 })
}

const APP_TEMPLATE = (realm: 'admin' | 'portal', preset: 'admin' | 'portal' | 'console' | 'service' | 'minimal', name: string) => {
  const importLine =
    preset === 'admin'
      ? "import { createAdminPreset } from '@comlino/admin'"
      : preset === 'portal' || preset === 'console'
        ? "import { createPortalPreset } from '@comlino/portal'"
        : ''
  const hasPreset = preset === 'admin' || preset === 'portal' || preset === 'console'
  const presetSetup =
    preset === 'admin'
      ? `const preset = createAdminPreset({ applicationId: '${name}', listen: true })`
      : preset === 'portal' || preset === 'console'
        ? `const preset = createPortalPreset({ applicationId: '${name}', listen: true })`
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
  modules: ${JSON.stringify(realm === 'admin' ? ['@comlino/ui-console', '@comlino/ui-admin'] : ['@comlino/ui-console', '@comlino/ui-portal'])}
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
async function createApp(context: CommandContext): Promise<void> {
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
        ...(needsWeb ? { '@comlino/ui-console': CLI_PACKAGE_VERSION } : {})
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
    await write(join(appDir, 'src', 'server', 'main.ts'), APP_TEMPLATE(app.realm, presetForApp as never, appId))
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

function homePage(id: string): string {
  return `dsl: '1.0'
page:
  id: ${id}
  title: Home
body:
  type: Page
  props:
    title: Welcome
  children:
    - type: Button
      props:
        text: Hello
      events:
        onClick:
          - action: message
            params:
              text: Hello from Comlino
              messageType: success
`
}

/** Generate a standalone extension or modules/ package skeleton. */
async function generateExtension(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const rawName = context.name as string
  const id = extensionId(rawName)
  const type = (context.type as string) ?? 'fullstack'
  if (!['backend', 'ui', 'fullstack'].includes(type)) throw new CliError('Invalid extension type', 2)
  const directory = context.dir
    ? resolve(context.cwd, context.dir as string)
    : resolve(root, 'modules', id.split('.').at(-1)!)
  if (existsSync(directory)) throw new CliError(`Extension directory already exists: ${directory}`, 2)
  const targets = ['portal']
  const manifest = {
    schemaVersion: '1.0',
    id,
    name: id,
    version: '0.1.0',
    publisher: 'example',
    license: 'MIT',
    category: type === 'backend' ? 'domain' : type === 'ui' ? 'ui' : 'fullstack',
    targets,
    compatibility: { comlino: CLI_PACKAGE_VERSION, cordis: '>=4.0.0-rc.0', pactor: '^1.0.0', databases: ['sqlite', 'mysql', 'postgresql'] },
    dependencies: { extensions: {}, optionalExtensions: {} },
    ...(type === 'ui' ? {} : {
      backend: {
        contributions: './dist/contributions.js',
        components: { shared: './dist/component.js', portal: './dist/portal/component.js' }
      }
    }),
    ...(type === 'backend' ? {} : {
      frontend: { modules: [{ id: `${id}-ui`, path: './module', targets }] }
    }),
    ...(type === 'ui' ? {} : {
      persistence: { namespace: id.split('.').at(-1)!.replace(/[^a-z0-9_]/g, '_'), migrations: './migrations' },
      configuration: { schema: './config/schema.json', defaults: './config/defaults.yaml' }
    }),
    lifecycle: { activation: 'restart', preserveData: true }
  }
  await write(join(directory, 'extension.yaml'), `${stringifyYaml(manifest)}`)
  await write(join(directory, 'package.json'), `${JSON.stringify({
    name: id,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: { build: 'tsc -b' },
    dependencies: {
      '@comlino/base': '^0.1.0',
      '@comlino/core': '^0.1.0',
      '@mikro-orm/core': '^7.2.13',
      '@mikro-orm/decorators': '^7.2.13',
      cordis: '4.0.0-rc.14'
    },
    devDependencies: { typescript: '^5.9.2', vitest: '^3.2.4' }
  }, null, 2)}\n`)
  await write(join(directory, 'tsconfig.json'), `${JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      declaration: true,
      outDir: 'dist',
      rootDir: 'src',
      skipLibCheck: true
    },
    include: ['src/**/*.ts']
  }, null, 2)}\n`)
  await write(join(directory, 'README.md'), `# ${id}\n\nBusiness extension generated by Comlino.\n`)
  if (type !== 'ui') {
    await write(join(directory, 'src', 'contributions.ts'), `import type { ContributionRegistrar } from '@comlino/core/runtime'

/** Start-phase declarations only: no DB, timers or external side effects. */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources([
    { code: '${id.split('.').at(-1)}.record:list', labelKey: '${id}.record.list', scope: 'tenant', targets: ['portal'] }
  ])
  registrar.migrations('./migrations')
}
`)
    await write(join(directory, 'src', 'component.ts'), `import type { Context } from 'cordis'

/** Runtime entry; register domain services here. */
export default function component(_ctx: Context): void {
  // const database = ctx.get('database')
}
`)
    await write(join(directory, 'src', 'portal', 'component.ts'), `export { default } from '../component.js'\n`)
    // A runnable prebuilt placeholder keeps validate/pack/install useful before
    // the developer replaces it with the real TypeScript build output.
    await write(join(directory, 'dist', 'contributions.js'), `export function contribute(registrar) {
  registrar.resources([
    { code: '${id.split('.').at(-1)}.record:list', labelKey: '${id}.record.list', scope: 'tenant', targets: ['portal'] }
  ])
  registrar.migrations('./migrations')
}\n`)
    await write(join(directory, 'dist', 'component.js'), `export default function component() { return () => {} }\n`)
    await write(join(directory, 'dist', 'portal', 'component.js'), `export { default } from '../component.js'\n`)
    await write(join(directory, 'config', 'schema.json'), JSON.stringify({ type: 'object', properties: {}, additionalProperties: true }, null, 2))
    await write(join(directory, 'config', 'defaults.yaml'), `{}\n`)
    for (const dialect of ['sqlite', 'mysql', 'postgresql']) {
      await write(join(directory, 'migrations', dialect, 'README.md'), `Place dialect-specific SQL migrations here. Logical ids are shared across dialects.\n`)
    }
    await write(join(directory, 'test', 'extension.test.ts'), `import { describe, expect, it } from 'vitest'\n\ndescribe('${id}', () => { it('is configured', () => expect(true).toBe(true)) })\n`)
  }
  if (type !== 'backend') {
    await write(join(directory, 'module', 'yaml', 'pages', 'home.page.yaml'), homePage(`${id}-home`))
    await write(join(directory, 'module', 'package.json'), `${JSON.stringify({ name: `${id}-ui`, version: '0.1.0' }, null, 2)}\n`)
  }
  await emit(context, { created: directory, id, type }, `Generated ${type} extension ${id} at ${directory}`)
}

/** Generate entity/repository/contract skeletons inside an extension. */
async function generateDomain(context: CommandContext): Promise<void> {
  const extension = context.extension ? resolve(context.cwd, context.extension as string) : rootOf(context)
  const name = requireSlug(String(context.name ?? ''), 'domain name').replaceAll('-', '_')
  const className = name.replace(/(^|_)([a-z])/g, (_m, _p, c: string) => c.toUpperCase())
  const scope = assertOneOf(context.scope as string | undefined, ['tenant', 'workspace', 'project', 'system'], 'scope', 'tenant')
  const base = scope === 'workspace' ? 'WorkspaceEntity' : scope === 'project' ? 'ProjectEntity' : scope === 'system' ? 'AdminEntity' : 'TenantEntity'
  const repositoryBase = scope === 'workspace' ? 'WorkspaceRepository' : scope === 'project' ? 'ProjectRepository' : scope === 'system' ? 'BaseRepository' : 'TenantRepository'
  const dir = join(extension, 'src', name)
  if (existsSync(dir)) throw new CliError(`Domain directory already exists: ${dir}`, 2)
  const id = extensionId(await extensionName(extension))
  const prefix = name.replace(/[^a-z0-9]/g, '').slice(0, 3).padEnd(3, 'x')
  await write(join(dir, `${name}.entity.ts`), `import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { ${base}, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: '${id.split('.').at(-1)!.replace(/[^a-z0-9_]/g, '_')}_${name}' })
export class ${className}Entity extends ${base} {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  ${name}Id: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return '${prefix}'
  }

  @Property({ type: 'string', length: 128 })
  name!: string
}
`)
  await write(join(dir, `${name}.repository.ts`), `import { ${repositoryBase} } from '@comlino/core/database'
import { ${className}Entity } from './${name}.entity.js'

export class ${className}Repository extends ${repositoryBase}<${className}Entity> {
  constructor(db: ConstructorParameters<typeof ${repositoryBase}>[0]) {
    super(db, {
      entity: ${className}Entity,
      resource: '${id.split('.').at(-1)}.${name}:list',
      idField: '${name}Id',
      updatableFields: ['name']
    })
  }
}
`)
  await write(join(dir, `${name}.contract.ts`), `import { defineCodes } from '@comlino/base'

export const ${className}Codes = defineCodes('${id.split('.').at(-1)!.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}', {
  INVALID_STATE: { httpStatus: 422, messageKey: '${id}.${name}.invalidState' }
})
`)
  await write(join(dir, 'index.ts'), `export * from './${name}.entity.js'\nexport * from './${name}.repository.js'\nexport * from './${name}.contract.js'\n`)
  await emit(context, { created: dir, name, scope }, `Generated domain ${name} in ${dir}`)
}

async function extensionName(directory: string): Promise<string> {
  const { loadManifest } = await import('@comlino/extensions')
  return (await loadManifest(directory)).manifest.id
}

/**
 * Resolve the framework versions actually installed in the project.
 *
 * A hardcoded `pactor: '1.0.0'` made every extension declaring
 * `compatibility.pactor: '>=1.55.0'` fail resolution in a project that ships
 * Pactor 1.72 — the version must come from the installed packages, and an
 * absent package means "not used", not "version 1.0.0".
 */
function installedVersion(appRoot: string, name: string): string | undefined {
  for (const base of [appRoot, dirname(appRoot)]) {
    const file = join(base, 'node_modules', name, 'package.json')
    if (!existsSync(file)) continue
    try {
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown }
      if (typeof pkg.version === 'string' && pkg.version !== '') return pkg.version
    } catch {
      // Malformed package metadata is reported by pnpm, not the CLI.
    }
  }
  return undefined
}

/**
 * Build the installer for a project.
 *
 * Extension state paths come from the application config (`extensionsRoot`,
 * `extensionsFile`, `lockFile`) whenever it declares them. Hardcoding
 * `<root>/config/extensions.yaml` made the CLI and the server read different
 * files as soon as a project moved that state elsewhere — the CLI reported
 * success while the lock the server verifies was never written.
 */
async function installerFor(
  root: string,
  profile: string,
  target: 'admin' | 'portal' | 'standalone' = 'portal'
): Promise<ExtensionInstaller> {
  // Multi-realm projects keep one desired state/lock per realm. Select the app
  // directory for the requested target; fall back to portal for older projects.
  const candidate = join(root, 'apps', target)
  const portalRoot = join(root, 'apps', 'portal')
  const realmRoot = existsSync(join(candidate, 'config')) ? candidate : portalRoot
  let config
  if (existsSync(join(realmRoot, 'config'))) {
    config = await loadApplicationConfig({ root: realmRoot, profile: profile as never })
  }
  const database = config?.database?.driver ?? 'sqlite'
  const allowUnsigned = profile !== 'prod'
  // Resolve versions from the app that will run the extension; the workspace
  // root is checked as a fallback for hoisted installs.
  const appRoot = existsSync(join(realmRoot, 'package.json')) ? realmRoot : root
  const pactor = installedVersion(appRoot, '@pactor-app/app') ?? installedVersion(appRoot, 'pactor-app')
  const cordis = installedVersion(appRoot, 'cordis')
  // Config paths are already absolute: `loadApplicationConfig` resolves them.
  const storeRoot = config?.extensionsRoot ?? join(root, 'extensions')
  const desiredPath = config?.extensionsFile ?? join(root, 'config', 'extensions.yaml')
  const lockPath = config?.lockFile ?? join(root, 'config', 'extensions.lock.yaml')
  return new ExtensionInstaller({
    store: new ArtifactStore(storeRoot, { allowUnsigned }),
    desiredPath,
    lockPath,
    // Lock URIs are stored relative to the project so the file is portable.
    root,
    framework: {
      comlino: CLI_VERSION,
      ...(cordis !== undefined ? { cordis } : {}),
      ...(pactor !== undefined ? { pactor } : {}),
      database,
      target
    },
    operations: new OperationLog(),
    allowUnsigned
  })
}

async function extensionInstall(context: CommandContext): Promise<void> {
  const format = context.format as string | undefined
  if (format && !['auto', 'zip', 'tgz', 'dir'].includes(format)) throw new CliError('Invalid format', 2)
  const root = rootOf(context)
  const target = (context.target as 'admin' | 'portal' | 'standalone' | undefined) ?? 'portal'
  const installer = await installerFor(root, context.profile, target)
  const source = resolve(context.cwd, context.source as string)
  const info = await stat(source)
  const result = info.isDirectory()
    ? await installer.installDirectory(source)
    : await installer.installArchive(source)
  await emit(
    context,
    { id: result.artifact.id, version: result.artifact.version, digest: result.artifact.digest, operationId: result.operationId },
    `Installed ${result.artifact.id}@${result.artifact.version} (${result.artifact.digest})`
  )
}

async function extensionValidate(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, context.path as string)
  const result = await diagnoseExtension(path)
  await emit(context, result, result.valid ? `Extension is valid: ${result.extensionId}@${result.version}` : result.issues.map((issue) => `${issue.severity}: ${issue.message}`).join('\n'))
  if (!result.valid) process.exitCode = 4
}

async function extensionPack(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, context.path as string)
  const format = (context.format as string) ?? 'zip'
  if (!['zip', 'tgz'].includes(format)) throw new CliError('Invalid format', 2)
  const validation = await validateExtensionDirectory(path)
  if (!validation.valid) throw new CliError(validation.issues.map((issue) => issue.message).join('; '), 4)
  // Output defaults to `<pkg>/dist/` (the documented location). Writing here is
  // safe: integrity is computed before the archive exists, and `collectFiles`
  // excludes `*.zip`/`*.tgz`, so the archive never includes itself.
  const out = context.out
    ? resolve(context.cwd, context.out as string)
    : join(path, 'dist', `${validation.manifest.id}-${validation.manifest.version}.${format}`)
  const result = await packExtension(path, out, format as 'zip' | 'tgz')
  await emit(context, { output: result.outputPath, digest: result.integrity.digest }, `Packed ${result.outputPath}`)
}

async function extensionList(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifacts = await installer.list()
  await emit(
    context,
    artifacts.map((artifact) => ({ id: artifact.id, version: artifact.version, digest: artifact.digest, targets: artifact.manifest.targets })),
    artifacts.map((artifact) => `${artifact.id}@${artifact.version} ${artifact.digest}`).join('\n') || 'No extensions installed'
  )
}

async function extensionInspect(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifact = await installer.inspect(context.id as string, context.version as string | undefined)
  if (!artifact) throw new CliError(`Extension not installed: ${context.id}`, 2)
  const desired = await installer.desired()
  const lock = await installer.lock()
  await emit(context, { artifact, desired: desired.extensions[context.id as string], lock: lock.extensions.find((entry) => entry.id === context.id) })
}

async function extensionEnable(context: CommandContext): Promise<void> {
  const selected = assertOneOf(context.target as string | undefined, [...EXTENSION_TARGETS, 'all'], 'target', 'all')
  const installer = await installerFor(
    rootOf(context),
    context.profile,
    selected === 'all' ? 'portal' : (selected as 'admin' | 'portal' | 'standalone')
  )
  const target = selected
  const targets = target === 'all'
    ? { admin: true, portal: true, standalone: true }
    : { [target]: true }
  await installer.enable({ id: context.id as string, version: context.version as string | undefined, targets })
  await emit(context, { enabled: context.id, targets }, `Enabled ${context.id}. Run "comlino extension plan" to preview deployment.`)
}

async function extensionDisable(context: CommandContext): Promise<void> {
  const target = assertOneOf(context.target as string | undefined, EXTENSION_TARGETS, 'target', 'portal')
  const installer = await installerFor(
    rootOf(context),
    context.profile,
    target as 'admin' | 'portal' | 'standalone'
  )
  await installer.disable(context.id as string, target as never)
  await emit(context, { disabled: context.id }, `Disabled ${context.id}`)
}

async function extensionUpgrade(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const installer = await installerFor(root, context.profile)
  if (context.source) {
    const source = resolve(context.cwd, context.source as string)
    const info = await stat(source)
    const result = info.isDirectory() ? await installer.installDirectory(source) : await installer.installArchive(source)
    await installer.enable({ id: result.artifact.id, version: result.artifact.version })
    await emit(context, { id: result.artifact.id, version: result.artifact.version }, `Installed and enabled ${result.artifact.id}@${result.artifact.version}`)
  } else {
    await installer.enable({ id: context.id as string, version: context.version as string | undefined })
    await emit(context, { id: context.id, version: context.version }, `Enabled ${context.id}`)
  }
}

async function extensionUninstall(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifact = await installer.inspect(context.id as string, context.version as string | undefined)
  if (!artifact) throw new CliError(`Extension not installed: ${context.id}`, 2)
  await installer.uninstall(artifact.id, artifact.version, artifact.digest)
  await emit(context, { uninstalled: artifact.id, version: artifact.version, dataPreserved: true }, `Uninstalled ${artifact.id}@${artifact.version}; business data preserved.`)
}

async function extensionPlan(context: CommandContext): Promise<void> {
  const target = (context.target as 'admin' | 'portal' | 'standalone' | undefined) ?? 'portal'
  const installer = await installerFor(rootOf(context), context.profile, target)
  const plan = await installer.plan()
  if (context.out) {
    const out = resolve(context.cwd, context.out as string)
    await write(out, `${JSON.stringify(plan, null, 2)}\n`)
  }
  await emit(
    context,
    plan,
    [
      `Plan ${plan.planId} revision ${plan.revision}`,
      ...plan.actions.map((action) => `${action.type} ${action.id}${action.fromVersion ? ` ${action.fromVersion} -> ${action.toVersion}` : action.toVersion ? ` ${action.toVersion}` : ''}`),
      ...plan.optionalMissing.map((entry) => `optional missing: ${entry.id} ${entry.range} (${entry.requiredBy})`)
    ].join('\n')
  )
}

async function extensionApply(context: CommandContext): Promise<void> {
  const planPath = resolve(context.cwd, context.plan as string)
  const plan = JSON.parse(await readFile(planPath, 'utf8')) as ExtensionPlan
  const installer = await installerFor(rootOf(context), context.profile, plan.target)
  const result = await installer.apply(plan)
  await emit(context, result, `Applied plan: revision ${result.revision}, ${result.actions} actions`)
}

async function extensionLink(context: CommandContext): Promise<void> {
  if (context.profile === 'prod') throw new CliError('extension link is available only outside the prod profile', 2)
  const directory = resolve(context.cwd, context.dir as string)
  const installer = await installerFor(rootOf(context), context.profile)
  const result = await installer.installDirectory(directory, { type: 'local', uri: directory })
  await installer.enable({ id: result.artifact.id, version: result.artifact.version, targets: { portal: true } })
  await emit(context, { linked: directory, id: result.artifact.id, version: result.artifact.version, devOnly: true }, `Linked ${directory} for local development (not for production).`)
}

/** Validate configs, extensions, DSL and resource roots. */
async function checkProject(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const issues: Array<{ severity: string; code: string; message: string }> = []
  for (const app of ['admin', 'portal']) {
    const appRoot = join(root, 'apps', app)
    if (!existsSync(join(appRoot, 'config'))) continue
    try {
      await loadApplicationConfig({ root: appRoot, profile: context.profile as never })
    } catch (error) {
      issues.push({ severity: 'error', code: 'CONFIG', message: `apps/${app}: ${(error as Error).message}` })
    }
    const yamlRoot = join(appRoot, 'src', 'server', 'yaml')
    if (existsSync(yamlRoot)) {
      try {
        const result = await validateResourceRoot(yamlRoot)
        if (!result.valid) issues.push({ severity: 'error', code: 'DSL', message: `apps/${app}: ${result.errors.join('; ')}` })
      } catch (error) {
        issues.push({ severity: 'error', code: 'DSL', message: `apps/${app}: ${(error as Error).message}` })
      }
    }
  }
  const modules = join(root, 'modules')
  if (existsSync(modules)) {
    for (const entry of await readdir(modules, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      try {
        const result = await diagnoseExtension(join(modules, entry.name))
        for (const issue of result.issues) issues.push({ severity: issue.severity, code: issue.code, message: `modules/${entry.name}: ${issue.message}` })
      } catch (error) {
        issues.push({ severity: 'error', code: 'EXTENSION', message: `modules/${entry.name}: ${(error as Error).message}` })
      }
    }
  }
  await emit(context, { valid: !issues.some((issue) => issue.severity === 'error'), issues }, issues.length ? issues.map((issue) => `${issue.severity}: ${issue.code} ${issue.message}`).join('\n') : 'No issues found')
  if (issues.some((issue) => issue.severity === 'error')) process.exitCode = 4
}

/** Diagnose environment, keys, configs and artifact integrity. */
async function doctor(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const checks: Array<{ id: string; ok: boolean; detail?: string }> = []
  checks.push({ id: 'node', ok: Number(process.versions.node.split('.')[0]) >= 22, detail: process.versions.node })
  checks.push({ id: 'pnpm-workspace', ok: existsSync(join(root, 'pnpm-workspace.yaml')) })
  const masterKey = process.env.COMLINO_MASTER_KEY
  checks.push({ id: 'master-key', ok: !!masterKey && Buffer.from(masterKey, 'base64').length === 32, detail: masterKey ? 'configured' : 'missing' })
  for (const app of ['admin', 'portal']) {
    if (!existsSync(join(root, 'apps', app, 'config'))) continue
    try {
      await loadApplicationConfig({ root: join(root, 'apps', app), profile: context.profile as never })
      checks.push({ id: `config:${app}`, ok: true })
    } catch (error) {
      checks.push({ id: `config:${app}`, ok: false, detail: (error as Error).message })
    }
  }
  const store = new ArtifactStore(join(root, 'extensions'), { allowUnsigned: true })
  for (const artifact of await store.list()) {
    try {
      await store.verify(artifact.path, artifact.digest)
      checks.push({ id: `artifact:${artifact.id}@${artifact.version}`, ok: true })
    } catch (error) {
      checks.push({ id: `artifact:${artifact.id}@${artifact.version}`, ok: false, detail: (error as Error).message })
    }
  }
  await emit(context, { ok: checks.every((check) => check.ok), checks }, checks.map((check) => `${check.ok ? 'ok' : 'FAIL'} ${check.id}${check.detail ? `: ${check.detail}` : ''}`).join('\n'))
  if (!checks.every((check) => check.ok)) process.exitCode = 4
}

/** Run the target project test command with the selected driver. */
async function runTests(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const driver = assertOneOf(context.driver as string | undefined, TEST_DRIVERS, 'driver', 'sqlite')
  const child = spawn('npx', ['vitest', 'run'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, COMLINO_TEST_DRIVER: driver }
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new CliError(`Tests failed with exit code ${code}`, 1))))
    child.on('error', reject)
  })
}

/** Start existing app server entries in development mode. */
async function dev(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, APP_TARGETS, 'target', 'all')
  const apps = (target === 'all' ? ['admin', 'portal'] : [target]).filter((app) =>
    existsSync(join(root, 'apps', app, 'src', 'server', 'main.ts'))
  )
  const children = apps.map((app) =>
    spawn('npx', ['tsx', join(root, 'apps', app, 'src', 'server', 'main.ts')], {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, COMLINO_PROFILE: context.profile }
    })
  )
  if (children.length === 0) throw new CliError('No app entry found', 2)
  await emit(context, { started: apps }, `Started ${apps.join(', ')}`)
  await new Promise<void>((resolve) => {
    const stop = () => {
      for (const child of children) child.kill('SIGTERM')
      resolve()
    }
    process.on('SIGINT', stop)
    process.on('SIGTERM', stop)
  })
}

/** Prepare deployment skeleton directories for targets. */
async function build(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, APP_TARGETS, 'target', 'all')
  const built: string[] = []
  for (const app of target === 'all' ? ['admin', 'portal'] : [target]) {
    const appRoot = join(root, 'apps', app)
    if (!existsSync(appRoot)) continue
    const dist = join(appRoot, 'dist')
    await mkdir(dist, { recursive: true })
    await write(join(dist, 'BUILD-INFO.json'), `${JSON.stringify({ target: app, builtAt: new Date().toISOString(), version: '0.1.0' }, null, 2)}\n`)
    built.push(app)
  }
  if (built.length === 0) throw new CliError('No apps found to build', 2)
  await emit(context, { built }, `Prepared distributions for ${built.join(', ')} (run your ESM build next).`)
}

/** Start a built server entry with the selected profile. */
async function start(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, START_TARGETS, 'target', 'portal')
  const main = join(root, 'apps', target, 'dist', 'server', 'main.js')
  if (!existsSync(main)) throw new CliError(`Built entry not found: ${main}`, 2)
  const child = spawn(process.execPath, [main], {
    cwd: join(root, 'apps', target),
    stdio: 'inherit',
    env: { ...process.env, COMLINO_PROFILE: context.profile }
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new CliError(`Application exited ${code}`, 1))))
    child.on('error', reject)
  })
}

async function loadCliConfig(root: string, profile: string) {
  for (const app of ['portal', 'admin']) {
    const appRoot = join(root, 'apps', app)
    if (existsSync(join(appRoot, 'config'))) {
      const config = await loadApplicationConfig({ root: appRoot, profile: profile as never })
      return { config, appRoot, app }
    }
  }
  throw new CliError('No application config found under apps/admin or apps/portal', 2)
}

/** Show configured driver and extension migration status. */
async function dbStatus(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const orm = await createOrm({ database: config.database, entities: [] })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  try {
    const installer = await installerFor(root, context.profile)
    const artifacts = await installer.list()
    const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
    const status = artifacts.length ? await coordinator.status(artifacts) : []
    await emit(context, { driver: config.database.driver, migrations: status }, JSON.stringify({ driver: config.database.driver, migrations: status }, null, 2))
  } finally {
    await db.close()
  }
}

/** List installed artifacts and declared migration directories. */
async function dbPlan(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const installer = await installerFor(root, context.profile)
  const artifacts = await installer.list()
  const plan = artifacts.map((artifact) => ({
    id: artifact.id,
    version: artifact.version,
    migrations: artifact.manifest.persistence?.migrations ?? null
  }))
  await emit(context, { driver: config.database.driver, plan }, JSON.stringify({ driver: config.database.driver, plan }, null, 2))
}

/** Create the current schema and run extension migrations. */
async function dbMigrate(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const entities = [...new Set([...consoleEntities('admin'), ...consoleEntities('portal')])]
  const orm = await createOrm({ database: config.database, entities: entities as never })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  try {
    const installer = await installerFor(root, context.profile)
    const artifacts = await installer.list()
    const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
    await db.createSchema()
    const result = await coordinator.run(artifacts)
    await emit(context, result, `Applied ${result.applied}, skipped ${result.skipped}, failed ${result.failed}`)
    if (result.failed > 0) process.exitCode = 5
  } finally {
    await db.close()
  }
}

/** Create a new dialect migration placeholder. */
async function dbGenerate(context: CommandContext): Promise<void> {
  const dialect = assertOneOf(context.dialect as string | undefined, DB_DIALECTS, 'dialect', 'sqlite')
  const directory = resolve(context.cwd, (context.extension as string | undefined) ?? '.', 'migrations', dialect)
  await mkdir(directory, { recursive: true })
  const name = `${Date.now()}_${requireSlug(String(context.name ?? ''), 'migration name')}`
  await write(join(directory, `${name}.sql`), `-- Migration: ${context.name}\n-- Review and keep the logical id identical across dialects.\n`)
  await emit(context, { created: join(directory, `${name}.sql`) }, `Created ${join(directory, `${name}.sql`)}`)
}

/** Seed command placeholder; projects provide their own seed script. */
async function dbSeed(context: CommandContext): Promise<void> {
  await emit(context, { seeded: false, message: 'No seed script generated.' })
}
