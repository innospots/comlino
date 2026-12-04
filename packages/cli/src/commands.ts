import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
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
  loadDesiredState,
  loadLock,
  packExtension,
  validateExtensionDirectory,
  type ExtensionPlan
} from '@comlino/extensions'
import { validateResourceRoot } from '@comlino/web'
import { CliError } from './bin.js'

export interface CommandContext {
  root?: string
  json: boolean
  profile: string
  cwd: string
  [key: string]: unknown
}

const FRAMEWORK = { comlino: '^1.0.0', cordis: '>=4.0.0-rc.0', pactor: '^1.0.0' }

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
      return emit(context, { seeded: false, message: 'No seed implementation is generated for this application.' })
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
  while (true) {
    if (existsSync(join(current, 'pnpm-workspace.yaml')) || existsSync(join(current, 'package.json'))) return current
    const parent = dirname(current)
    if (parent === current) throw new CliError('Could not find a workspace root; pass --root <dir>', 2)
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

function extensionId(name: string): string {
  const clean = slug(name)
  return clean.includes('.') ? clean : `example.${clean}`
}

async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, { mode: 0o600 })
}

const APP_TEMPLATE = (realm: 'admin' | 'portal', preset: 'admin' | 'portal' | 'console' | 'service' | 'minimal', name: string) => `import { fileURLToPath } from 'node:url'
import { bootstrapApplication } from '@comlino/core'
${preset === 'admin' ? "import { createAdminPreset } from '@comlino/admin'" : preset === 'portal' || preset === 'console' ? "import { createPortalPreset } from '@comlino/portal'" : ''}
const root = fileURLToPath(new URL('../..', import.meta.url))
const preset = ${
  preset === 'admin'
    ? "createAdminPreset({ applicationId: '${name}', listen: true })"
    : preset === 'portal'
      ? "createPortalPreset({ applicationId: '${name}', listen: true })"
      : preset === 'console'
        ? "createPortalPreset({ applicationId: '${name}', listen: true })"
        : ''
}
const app = await bootstrapApplication({
  root,
  target: '${realm}',
  ...(preset ? { sources: [preset.source], components: preset.components } : {
    components: [{ id: 'app.hello', apply: () => undefined }]
  }),
  core: {
    ...(preset ? { database: { createSchema: true, entities: preset.entities as unknown as Function[] } } : {}),
    security: {
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: '${realm.toUpperCase()}_AUTH_KEY'
    }
  }
})
const shutdown = async () => { await app.stop(); process.exit(0) }
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
console.log('${name} ${realm} ready')
`

function configFor(name: string, realm: 'admin' | 'portal', port: number, preset: string): string {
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
  const web = ['minimal'].includes(preset)
    ? ''
    : `web:
  enabled: true
  mode: development
  resourceRoot: ./src/server/yaml
  publicRoot: ./public
  hmr: true
  modules: ['@comlino/ui-console']
`
  const out = `schemaVersion: '1.0'
application:
  id: ${name}
  realm: ${realm}
  profile: dev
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
  cookie: {secure: false, httpOnly: true, sameSite: lax}
  keyProvider: {type: environment, reference: COMLINO_MASTER_KEY}
  authKeyRef: ${realm.toUpperCase()}_AUTH_KEY
  masking: true
extensionsFile: ../../config/extensions.yaml
lockFile: ../../config/extensions.lock.yaml
`
  return out
}

async function createApp(context: CommandContext): Promise<void> {
  const name = context.name as string
  const preset = (context.preset as string) ?? 'minimal'
  if (!['minimal', 'service', 'console', 'portal', 'admin-portal'].includes(preset)) {
    throw new CliError(`Unknown preset: ${preset}`, 2)
  }
  const root = context.dir ? resolve(context.cwd, context.dir as string) : resolve(context.cwd, name)
  if (existsSync(root)) {
    const entries = await readdir(root)
    if (entries.length > 0) throw new CliError(`Target directory is not empty: ${root}`, 2)
  }
  await mkdir(root, { recursive: true })
  const appId = slug(name)
  const needsAdmin = preset === 'admin-portal'
  const needsPortal = ['portal', 'admin-portal'].includes(preset) || preset === 'console'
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
        '@comlino/core': 'workspace:*',
        ...(needsAdmin ? { '@comlino/admin': 'workspace:*' } : {}),
        ...(needsPortal ? { '@comlino/portal': 'workspace:*' } : {}),
        ...(preset === 'console' ? { '@comlino/console': 'workspace:*' } : {})
      },
      devDependencies: { '@comlino/cli': 'workspace:*', typescript: '^5.9.2', vitest: '^3.2.4' }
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
    await write(join(appDir, 'config', `application.${context.profile}.yaml`), configFor(appId, app.realm, app.port, preset))
    await write(join(appDir, 'config', 'application.prod.yaml'), configFor(appId, app.realm, app.port, preset).replace('profile: dev', 'profile: prod').replace(/mode: development/g, 'mode: production').replace(/hmr: true/g, 'hmr: false').replace('secure: false', 'secure: true'))
    await write(join(appDir, 'src', 'server', 'yaml', 'pages', 'home.page.yaml'), homePage(`${appId}-home`))
    await write(join(appDir, 'src', 'server', 'yaml', 'sitemap.yaml'), `pages:\n  - id: ${appId}-home\n    path: /\n    title: Home\n`)
    await write(join(appDir, 'index.html'), `<!doctype html><html><body><div id="root"></div><script type="module" src="/src/web/main.ts"></script></body></html>\n`)
    await write(join(appDir, 'src', 'web', 'main.ts'), `// Pactor client entry; generated modules are imported at build time.\n`)
    await write(join(appDir, 'public', '.gitkeep'), '')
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
    compatibility: { comlino: '^1.0.0', cordis: '>=4.0.0-rc.0', pactor: '^1.0.0', databases: ['sqlite', 'mysql', 'postgresql'] },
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
  await write(join(directory, 'package.json'), `${JSON.stringify({ name: id, version: '0.1.0', private: true, type: 'module', scripts: { build: 'tsc -b' } }, null, 2)}\n`)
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

async function generateDomain(context: CommandContext): Promise<void> {
  const extension = context.extension ? resolve(context.cwd, context.extension as string) : rootOf(context)
  const name = slug(context.name as string).replaceAll('-', '_')
  const className = name.replace(/(^|_)([a-z])/g, (_m, _p, c: string) => c.toUpperCase())
  const scope = (context.scope as string) ?? 'tenant'
  const base = scope === 'workspace' ? 'WorkspaceEntity' : scope === 'project' ? 'ProjectEntity' : scope === 'system' ? 'AdminEntity' : 'TenantEntity'
  const dir = join(extension, 'src', name)
  const id = extensionId(await extensionName(extension))
  const prefix = name.replace(/[^a-z0-9]/g, '').slice(0, 3).padEnd(3, 'x')
  await write(join(dir, `${name}.entity.ts`), `import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { ${base}, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ tableName: '${id.split('.').at(-1)}_${name}' })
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
  await write(join(dir, `${name}.repository.ts`), `import { ${base.replace('Entity', 'Repository')} } from '@comlino/core/database'
import { ${className}Entity } from './${name}.entity.js'

export class ${className}Repository extends ${base.replace('Entity', 'Repository')}<${className}Entity> {
  constructor(db: ConstructorParameters<typeof ${base.replace('Entity', 'Repository')}>[0]) {
    super(db, { entity: ${className}Entity, resource: '${id.split('.').at(-1)}.${name}:list', updatableFields: ['name'] })
  }
}
`)
  await write(join(dir, `${name}.contract.ts`), `import { defineCodes } from '@comlino/base'

export const ${className}Codes = defineCodes('${id.split('.').at(-1)!.toUpperCase()}', {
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

async function installerFor(root: string, profile: string): Promise<ExtensionInstaller> {
  let config
  try {
    config = await loadApplicationConfig({ root: join(root, 'apps', 'portal'), profile: profile as never })
  } catch {
    config = undefined
  }
  const database = config?.database?.driver ?? 'sqlite'
  return new ExtensionInstaller({
    store: new ArtifactStore(join(root, 'extensions'), { allowUnsigned: true }),
    desiredPath: join(root, 'config', 'extensions.yaml'),
    lockPath: join(root, 'config', 'extensions.lock.yaml'),
    framework: { comlino: '1.0.0', cordis: '4.0.0', pactor: '1.0.0', database, target: 'portal' },
    operations: new OperationLog(),
    allowUnsigned: true
  })
}

async function extensionInstall(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const installer = await installerFor(root, context.profile)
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
  const out = context.out ? resolve(context.cwd, context.out as string) : join(path, 'dist', `${validation.manifest.id}-${validation.manifest.version}.${format}`)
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
  const installer = await installerFor(rootOf(context), context.profile)
  const targets = context.target === 'all'
    ? { admin: true, portal: true, standalone: true }
    : { [context.target as string]: true }
  await installer.enable({ id: context.id as string, version: context.version as string | undefined, targets })
  await emit(context, { enabled: context.id, targets }, `Enabled ${context.id}. Run "comlino extension plan" to preview deployment.`)
}

async function extensionDisable(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  await installer.disable(context.id as string, context.target as never)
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
  const installer = await installerFor(rootOf(context), context.profile)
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
  const installer = await installerFor(rootOf(context), context.profile)
  const result = await installer.apply(plan)
  await emit(context, result, `Applied plan: revision ${result.revision}, ${result.actions} actions`)
}

async function extensionLink(context: CommandContext): Promise<void> {
  const directory = resolve(context.cwd, context.dir as string)
  const installer = await installerFor(rootOf(context), context.profile)
  const result = await installer.installDirectory(directory, { type: 'local', uri: directory })
  await installer.enable({ id: result.artifact.id, version: result.artifact.version, targets: { [context.profile === 'prod' ? 'portal' : 'portal']: true } })
  await emit(context, { linked: directory, id: result.artifact.id, version: result.artifact.version, devOnly: true }, `Linked ${directory} for local development (not for production).`)
}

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
      const result = await validateResourceRoot(yamlRoot)
      if (!result.valid) issues.push({ severity: 'error', code: 'DSL', message: `apps/${app}: ${result.errors.join('; ')}` })
    }
  }
  const modules = join(root, 'modules')
  if (existsSync(modules)) {
    for (const entry of await readdir(modules, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const result = await diagnoseExtension(join(modules, entry.name))
      for (const issue of result.issues) issues.push({ severity: issue.severity, code: issue.code, message: `modules/${entry.name}: ${issue.message}` })
    }
  }
  await emit(context, { valid: !issues.some((issue) => issue.severity === 'error'), issues }, issues.length ? issues.map((issue) => `${issue.severity}: ${issue.code} ${issue.message}`).join('\n') : 'No issues found')
  if (issues.some((issue) => issue.severity === 'error')) process.exitCode = 4
}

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

async function runTests(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const child = spawn('npx', ['vitest', 'run'], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, COMLINO_TEST_DRIVER: context.driver as string }
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new CliError(`Tests failed with exit code ${code}`, 1))))
    child.on('error', reject)
  })
}

async function dev(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = context.target as string
  const apps = target === 'all' ? ['admin', 'portal'] : [target]
  const children = apps
    .filter((app) => existsSync(join(root, 'apps', app, 'src', 'server', 'main.ts')))
    .map((app) =>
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

async function build(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = context.target as string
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

async function start(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = context.target as string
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

async function dbStatus(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const orm = await createOrm({ database: config.database, entities: [] })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  const installer = await installerFor(root, context.profile)
  const artifacts = await installer.list()
  const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
  const status = artifacts.length ? await coordinator.status(artifacts) : []
  await emit(context, { driver: config.database.driver, migrations: status }, JSON.stringify({ driver: config.database.driver, migrations: status }, null, 2))
  await db.close()
}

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

async function dbMigrate(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const { config } = await loadCliConfig(root, context.profile)
  if (!config.database) throw new CliError('No database configured', 2)
  const realm = config.application.realm === 'admin' ? 'admin' : 'portal'
  const orm = await createOrm({ database: config.database, entities: consoleEntities(realm) as never })
  const db = new DatabaseService(new (await import('cordis')).Context(), orm)
  const installer = await installerFor(root, context.profile)
  const artifacts = await installer.list()
  const coordinator = new ExtensionMigrationCoordinator({ db, database: config.database })
  await db.createSchema()
  const result = await coordinator.run(artifacts)
  await emit(context, result, `Applied ${result.applied}, skipped ${result.skipped}, failed ${result.failed}`)
  await db.close()
  if (result.failed > 0) process.exitCode = 5
}

async function dbGenerate(context: CommandContext): Promise<void> {
  const dialect = (context.dialect as string) ?? 'sqlite'
  const directory = resolve(context.cwd, context.extension as string ?? '.', 'migrations', dialect)
  await mkdir(directory, { recursive: true })
  const name = `${Date.now()}_${slug(context.name as string)}`
  await write(join(directory, `${name}.sql`), `-- Migration: ${context.name}\n-- Review and keep the logical id identical across dialects.\n`)
  await emit(context, { created: join(directory, `${name}.sql`) }, `Created ${join(directory, `${name}.sql`)}`)
}

async function dbSeed(context: CommandContext): Promise<void> {
  await emit(context, { seeded: false, message: 'No seed script generated.' })
}
