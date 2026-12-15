import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { loadApplicationConfig, type AppProfile } from '@comlino/core/config'
import { ArtifactStore } from '@comlino/extensions'
import { validateResourceRoot } from '@comlino/web'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write,TEST_DRIVERS } from '../shared/command-context.js'
import { explainExtension } from '../extensions/explain.js'
import { installerFor } from '../extensions/installer.js'

const APP_TARGETS = ['admin', 'portal', 'all'] as const

const START_TARGETS = ['admin', 'portal', 'standalone'] as const

/** Validate configs, extensions, DSL and resource roots. */
export async function checkProject(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const issues: Array<{ severity: string; code: string; message: string }> = []
  for (const app of ['admin', 'portal']) {
    const appRoot = join(root, 'apps', app)
    if (!existsSync(join(appRoot, 'config'))) continue
    try {
      await loadApplicationConfig({ root: appRoot, profile: context.profile as AppProfile })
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
  for (const container of ['modules', 'packages']) {
    const directory = join(root, container)
    if (!existsSync(directory)) continue
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      const extensionRoot = join(directory, entry.name)
      if (!existsSync(join(extensionRoot, 'extension.yaml'))) continue
      try {
        const result = await explainExtension(extensionRoot)
        for (const issue of result.checks) {
          issues.push({
            severity: issue.severity,
            code: issue.code,
            message: `${container}/${entry.name}: ${issue.message}`
          })
        }
        const sourceRoot = join(extensionRoot, 'src')
        if (existsSync(sourceRoot)) {
          for (const file of await sourceFiles(sourceRoot)) {
            const source = await readFile(file, 'utf8')
            const relative = file.slice(root.length + 1)
            if (/boundaryRepository\s*\([\s\S]*?\{\s*\}\s*\)/.test(source)) {
              issues.push({
                severity: 'error',
                code: 'SCOPE001',
                message: `${relative}: boundaryRepository with an empty scope bypasses data scope; use db.repository(entity, dataScope) or systemRepository with a reason`
              })
            }
            if (/\bdb\.(?:em\(\)|raw)\b/.test(source)) {
              issues.push({
                severity: 'error',
                code: 'SCOPE002',
                message: `${relative}: direct db.em()/db.raw access bypasses the scoped repository layer`
              })
            }
            if (/\brequest\.headers\.cookie\b/.test(source)) {
              issues.push({
                severity: 'warning',
                code: 'SCOPE004',
                message: `${relative}: read data scope from request.context.dataScope, not request.headers.cookie`
              })
            }
            if (/\.endpoint\.ts$/.test(file) && /\brunAsSystem\s*\(/.test(source)) {
              issues.push({
                severity: 'error',
                code: 'SCOPE006',
                message: `${relative}: HTTP endpoints must not call runAsSystem(); move cross-scope work to a job or service route`
              })
            }
            if (
              /\.endpoint\.ts$/.test(file) &&
              !/register-[^/]*\.endpoint\.ts$/.test(file) &&
              /access:\s*\{\s*type:\s*'resource'[^}]*scope:\s*'(?:tenant|workspace|project)'/.test(source) &&
              !/dataScope\s*:/.test(source)
            ) {
              issues.push({
                severity: 'error',
                code: 'SCOPE005',
                message: `${relative}: scoped resource endpoint must declare dataScope: { require: 'tenant' | 'workspace' | 'project' }`
              })
            }
          }
        }
      } catch (error) {
        issues.push({ severity: 'error', code: 'EXTENSION', message: `${container}/${entry.name}: ${(error as Error).message}` })
      }
    }
  }
  await emit(context, { valid: !issues.some((issue) => issue.severity === 'error'), issues }, issues.length ? issues.map((issue) => `${issue.severity}: ${issue.code} ${issue.message}`).join('\n') : 'No issues found')
  if (issues.some((issue) => issue.severity === 'error')) process.exitCode = 4
}

/** Recursively list TypeScript sources, skipping build output and tests. */
async function sourceFiles(directory: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.name === 'dist' || entry.name === 'node_modules' || entry.name === 'test' || entry.name === 'tests') continue
    const full = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...(await sourceFiles(full)))
    else if (entry.isFile() && /\.(?:ts|tsx|mts|cts)$/.test(entry.name)) files.push(full)
  }
  return files
}

/** Diagnose environment, keys, configs and artifact integrity. */
export async function doctor(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const checks: Array<{ id: string; ok: boolean; detail?: string }> = []
  checks.push({ id: 'node', ok: Number(process.versions.node.split('.')[0]) >= 22, detail: process.versions.node })
  checks.push({ id: 'pnpm-workspace', ok: existsSync(join(root, 'pnpm-workspace.yaml')) })
  const masterKey = process.env.COMLINO_MASTER_KEY
  checks.push({ id: 'master-key', ok: !!masterKey && Buffer.from(masterKey, 'base64').length === 32, detail: masterKey ? 'configured' : 'missing' })
  for (const app of ['admin', 'portal']) {
    if (!existsSync(join(root, 'apps', app, 'config'))) continue
    try {
      await loadApplicationConfig({ root: join(root, 'apps', app), profile: context.profile as AppProfile })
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
export async function runTests(context: CommandContext): Promise<void> {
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
export async function dev(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, APP_TARGETS, 'target', 'all')
  const apps = (target === 'all' ? ['admin', 'portal'] : [target]).filter((app) =>
    existsSync(join(root, 'apps', app, 'src', 'server', 'dev.ts')) ||
    existsSync(join(root, 'apps', app, 'src', 'server', 'main.ts'))
  )
  const children = apps.map((app) => {
    const appRoot = join(root, 'apps', app)
    const devEntry = join(appRoot, 'src', 'server', 'dev.ts')
    const entry = existsSync(devEntry) ? devEntry : join(appRoot, 'src', 'server', 'main.ts')
    return spawn('pnpm', ['exec', 'tsx', '--env-file-if-exists=../../.env', entry], {
      cwd: appRoot,
      stdio: 'inherit',
      env: { ...process.env, COMLINO_PROFILE: context.profile }
    })
  })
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

/** Build server ESM and every frontend module into per-realm dist output. */
export async function build(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, APP_TARGETS, 'target', 'all')
  const built: Array<{ target: string; client: boolean; server: boolean }> = []
  for (const app of target === 'all' ? ['admin', 'portal'] : [target]) {
    const appRoot = join(root, 'apps', app)
    if (!existsSync(appRoot)) continue
    const packageFile = join(appRoot, 'package.json')
    const packageVersion = existsSync(packageFile)
      ? JSON.parse(await readFile(packageFile, 'utf8')).version ?? '0.1.0'
      : '0.1.0'
    const client = existsSync(join(appRoot, 'vite.config.ts'))
    if (client) await runCommandIn(appRoot, 'pnpm', ['exec', 'vite', 'build'], 'Vite build')
    const server = existsSync(join(appRoot, 'tsconfig.server.json'))
    if (server) await runCommandIn(appRoot, 'pnpm', ['exec', 'tsc', '-p', 'tsconfig.server.json'], 'TypeScript server build')
    const dist = join(appRoot, 'dist')
    await mkdir(dist, { recursive: true })
    await write(join(dist, 'BUILD-INFO.json'), `${JSON.stringify({
      target: app,
      version: packageVersion,
      builtAt: new Date().toISOString(),
      client,
      server
    }, null, 2)}\n`)
    if (client && !existsSync(join(dist, 'web', 'index.html'))) {
      throw new CliError(`Client build did not produce dist/web/index.html for ${app}`, 1)
    }
    if (client && !existsSync(join(dist, 'web', 'comlino-modules.json'))) {
      throw new CliError(`Client build did not produce dist/web/comlino-modules.json for ${app}`, 1)
    }
    if (server && !existsSync(join(dist, 'server', 'main.js'))) {
      throw new CliError(`Server build did not produce dist/server/main.js for ${app}`, 1)
    }
    built.push({ target: app, client, server })
  }
  if (built.length === 0) throw new CliError('No apps found to build', 2)
  await emit(context, { built }, `Built ${built.map((entry) => entry.target).join(', ')}`)
}

async function runCommandIn(cwd: string, command: string, args: string[], label: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit', env: process.env })
    child.on('exit', (code) => code === 0 ? resolve() : reject(new CliError(`${label} failed with exit code ${code}`, 1)))
    child.on('error', reject)
  })
}

/** Build and package one immutable artifact per realm. */
export async function release(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, APP_TARGETS, 'target', 'all')
  await build({ ...context, target })
  const releaseRoot = join(root, 'release')
  await mkdir(releaseRoot, { recursive: true })
  const released: Array<{ target: string; output: string; digest: string }> = []
  const rootPackage = existsSync(join(root, 'package.json'))
    ? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { name?: string; version?: string }
    : {}
  for (const app of target === 'all' ? ['admin', 'portal'] : [target]) {
    const appRoot = join(root, 'apps', app)
    if (!existsSync(appRoot)) continue
    if (!existsSync(join(appRoot, 'dist', 'server', 'main.js'))) throw new CliError(`Build output missing for ${app}; run comlino build first`, 1)
    const appPackage = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8')) as { version?: string }
    const staging = join(releaseRoot, `.staging-${app}`)
    rmSync(staging, { recursive: true, force: true })
    const stagedApp = join(staging, 'apps', app)
    mkdirSync(stagedApp, { recursive: true })
    // Ship runtime assets only. Source, tests, local env and dev config stay out;
    // shell YAML is kept at its configured path (`web.resourceRoot`).
    for (const entry of ['dist', 'config', 'public', 'package.json']) {
      const source = join(appRoot, entry)
      if (!existsSync(source)) continue
      cpSync(source, join(stagedApp, entry), {
        recursive: true,
        filter: (candidate) =>
          !candidate.endsWith('.map') &&
          !candidate.endsWith('.d.ts') &&
          !candidate.endsWith('.tsbuildinfo')
      })
    }
    const shellYaml = join(appRoot, 'src', 'server', 'yaml')
    if (existsSync(shellYaml)) cpSync(shellYaml, join(stagedApp, 'src', 'server', 'yaml'), { recursive: true })
    if (existsSync(join(root, 'config'))) cpSync(join(root, 'config'), join(staging, 'config'), { recursive: true })
    // Only artifacts selected by this realm's lock belong in the release; the
    // local store may also hold old versions or portal-only extensions.
    const installer = await installerFor(root, context.profile, app as 'admin' | 'portal')
    const lock = await installer.lock()
    const installed = await installer.list()
    for (const locked of lock.extensions) {
      const artifact = installed.find(
        (candidate) =>
          candidate.id === locked.id &&
          candidate.version === locked.version &&
          (locked.digest === undefined || candidate.digest === locked.digest)
      )
      if (artifact === undefined) continue
      const digest = artifact.digest.replace(/^sha256:/, '')
      cpSync(artifact.path, join(staging, 'extensions', artifact.id, artifact.version, digest), {
        recursive: true
      })
    }
    mkdirSync(join(staging, 'data'), { recursive: true })
    writeFileSync(join(staging, 'data', '.gitkeep'), '')
    writeFileSync(join(staging, 'release.json'), `${JSON.stringify({
      realm: app,
      name: rootPackage.name ?? 'comlino-app',
      version: rootPackage.version ?? appPackage.version ?? '0.1.0',
      builtAt: new Date().toISOString(),
      appDir: `apps/${app}`,
      profile: 'prod'
    }, null, 2)}\n`)
    writeFileSync(join(staging, 'README.md'), `# ${rootPackage.name ?? 'Comlino'} ${app}\n\nThis release contains built app assets, config, shell YAML and extension artifacts. Runtime dependencies are not vendored; install them with the same package manager used by the deployment.\n`)
    const releaseName = (rootPackage.name ?? 'comlino-app').replace(/^@[^/]+\//, '')
    const output = join(releaseRoot, `${releaseName}-${app}-${appPackage.version ?? '0.1.0'}.tgz`)
    const result = spawnSync('tar', ['-czf', output, '-C', staging, '.'], { stdio: 'inherit' })
    if (result.status !== 0) throw new CliError(`tar failed for ${app}`, 1)
    const digest = createHash('sha256').update(readFileSync(output)).digest('hex')
    writeFileSync(`${output}.sha256`, `${digest}\n`)
    rmSync(staging, { recursive: true, force: true })
    released.push({ target: app, output, digest })
  }
  if (released.length === 0) throw new CliError('No apps found to release', 2)
  await emit(context, { released }, released.map((entry) => `${entry.target}: ${entry.output} (${entry.digest})`).join('\n'))
}

/** Start a built server entry with the selected profile. */
export async function start(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, START_TARGETS, 'target', 'portal')
  const main = join(root, 'apps', target, 'dist', 'server', 'main.js')
  if (!existsSync(main)) throw new CliError(`Built entry not found: ${main}`, 2)
  const child = spawn(process.execPath, ['--env-file-if-exists=../../.env', main], {
    cwd: join(root, 'apps', target),
    stdio: 'inherit',
    env: { ...process.env, COMLINO_PROFILE: context.profile }
  })
  await new Promise<void>((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new CliError(`Application exited ${code}`, 1))))
    child.on('error', reject)
  })
}
