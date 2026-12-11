import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir,readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { loadApplicationConfig, type AppProfile } from '@comlino/core/config'
import { ArtifactStore,diagnoseExtension } from '@comlino/extensions'
import { validateResourceRoot } from '@comlino/web'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write,TEST_DRIVERS } from '../shared/command-context.js'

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
export async function build(context: CommandContext): Promise<void> {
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
export async function start(context: CommandContext): Promise<void> {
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
