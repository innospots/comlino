import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fetchGitSource, fetchNpmSource, packExtension, SourceSecurityError, type ExtensionPlan } from '@comlino/extensions'
import type { Realm } from '@comlino/base'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write } from '../shared/command-context.js'
import { explainExtension } from './explain.js'
import { installerFor } from './installer.js'

const EXTENSION_TARGETS = ['admin', 'portal', 'standalone'] as const

interface AcquiredSource { directory?: string; archive?: string; cleanup: () => Promise<void> }

function gitRef(source: string): string | undefined { const index = source.lastIndexOf('#'); return index >= 0 ? source.slice(index + 1) : undefined }

function gitUrl(source: string): string {
  const withoutPrefix = source.startsWith('git+') ? source.slice(4) : source
  const index = withoutPrefix.lastIndexOf('#')
  return index >= 0 ? withoutPrefix.slice(0, index) : withoutPrefix
}

function looksGit(source: string): boolean { return source.startsWith('git+') || source.startsWith('git@') || source.startsWith('ssh://') || /(^|\/)git@/.test(source) || /\.git(?:#|$)/.test(source) }

function looksNpm(source: string): boolean { return /^(@[a-z0-9._-]+\/)?[a-z0-9._-]+(@[^/\s]+)?$/i.test(source) }

async function acquireSource(context: CommandContext): Promise<AcquiredSource> {
  const raw = String(context.source ?? '')
  const local = resolve(context.cwd, raw)
  if (existsSync(local)) {
    const info = await stat(local)
    return info.isDirectory()
      ? { directory: local, cleanup: async () => undefined }
      : { archive: local, cleanup: async () => undefined }
  }
  if (looksGit(raw)) {
    const ref = (context.ref as string | undefined) ?? gitRef(raw)
    if (!ref) throw new CliError('Git source requires #<ref> or --ref <ref>', 2)
    const hosts = Array.isArray(context.gitHosts)
      ? context.gitHosts.map(String)
      : typeof context.gitHosts === 'string' ? context.gitHosts.split(',').map((entry) => entry.trim()).filter(Boolean) : []
    try {
      const fetched = await fetchGitSource(gitUrl(raw), ref, { allowedHosts: hosts })
      return { directory: fetched.directory, cleanup: fetched.cleanup }
    } catch (error) {
      if (error instanceof SourceSecurityError) throw new CliError(error.message, 4)
      throw error
    }
  }
  if (looksNpm(raw)) {
    const destination = await mkdtemp(join(tmpdir(), 'comlino-npm-'))
    try {
      const fetched = await fetchNpmSource(raw, destination)
      return { archive: fetched.archive, cleanup: async () => rm(destination, { recursive: true, force: true }) }
    } catch (error) {
      await rm(destination, { recursive: true, force: true }).catch(() => undefined)
      if (error instanceof SourceSecurityError) throw new CliError(error.message, 4)
      throw error
    }
  }
  throw new CliError(`Extension source not found: ${raw}`, 2)
}

async function installSource(installer: Awaited<ReturnType<typeof installerFor>>, acquired: AcquiredSource) {
  return acquired.directory !== undefined
    ? installer.installDirectory(acquired.directory)
    : installer.installArchive(acquired.archive!)
}

export async function extensionInstall(context: CommandContext): Promise<void> {
  const format = context.format as string | undefined
  if (format && !['auto', 'zip', 'tgz', 'dir'].includes(format)) throw new CliError('Invalid format', 2)
  const root = rootOf(context)
  const target = (context.target as 'admin' | 'portal' | 'standalone' | undefined) ?? 'portal'
  const installer = await installerFor(root, context.profile, target)
  const acquired = await acquireSource(context)
  try {
    const result = await installSource(installer, acquired)
    await emit(
      context,
      { id: result.artifact.id, version: result.artifact.version, digest: result.artifact.digest, operationId: result.operationId },
      `Installed ${result.artifact.id}@${result.artifact.version} (${result.artifact.digest})`
    )
  } finally {
    await acquired.cleanup().catch(() => undefined)
  }
}

export async function extensionValidate(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, context.path as string)
  const explained = await explainExtension(path)
  const result = {
    valid: explained.valid,
    issues: explained.checks,
    extensionId: explained.extension.id,
    version: explained.extension.version
  }
  await emit(
    context,
    result,
    result.valid
      ? `Extension is valid: ${result.extensionId}@${result.version}`
      : result.issues.map((issue) => `${issue.severity}: ${issue.message}`).join('\n')
  )
  if (!result.valid) process.exitCode = 4
}

/**
 * Read-only explanation of the package, module and resource configuration.
 *
 * `validate` answers "is this installable"; `explain` answers "how is this
 * extension wired and which cross-file contracts does it satisfy".
 */
export async function extensionExplain(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, (context.path as string | undefined) ?? '.')
  const result = await explainExtension(path)
  const lines = [
    `${result.extension.id}@${result.extension.version}  targets=${result.extension.targets.join(',')}${result.extension.category ? `  category=${result.extension.category}` : ''}`,
    `package: ${result.package.name ?? '(missing)'}@${result.package.version ?? '(missing)'}`,
    `frontend: ${result.extension.frontend} module(s)  backend: ${result.extension.backend ? 'yes' : 'no'}`,
    ...(result.pactor !== undefined
      ? [
          `pactor: id=${result.pactor.id ?? '-'} basePath=${result.pactor.basePath ?? '-'} yamlRoot=${result.pactor.yamlRoot ?? '-'} clientEntry=${result.pactor.clientEntry ?? '-'}`
        ]
      : []),
    ...(result.resourceCatalog !== undefined
      ? [
          `catalog: ${result.resourceCatalog.catalogId ?? '-'} domains=${result.resourceCatalog.domains} resources=${result.resourceCatalog.resources.length}`
        ]
      : []),
    'checks:',
    ...(result.checks.length === 0
      ? ['  ok']
      : result.checks.map((check) => `  [${check.severity}] ${check.code}: ${check.message}`))
  ]
  await emit(context, result, lines.join('\n'))
  if (!result.valid) process.exitCode = 4
}

export async function extensionPack(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, context.path as string)
  const format = (context.format as string) ?? 'zip'
  if (!['zip', 'tgz'].includes(format)) throw new CliError('Invalid format', 2)
  const explained = await explainExtension(path)
  if (!explained.valid) {
    const errors = explained.checks.filter((issue) => issue.severity === 'error')
    throw new CliError(errors.map((issue) => issue.message).join('; '), 4)
  }
  // Output defaults to `<pkg>/dist/` (the documented location). Writing here is
  // safe: integrity is computed before the archive exists, and `collectFiles`
  // excludes `*.zip`/`*.tgz`, so the archive never includes itself.
  const out = context.out
    ? resolve(context.cwd, context.out as string)
    : join(path, 'dist', `${explained.extension.id}-${explained.extension.version}.${format}`)
  const result = await packExtension(path, out, format as 'zip' | 'tgz')
  await emit(context, { output: result.outputPath, digest: result.integrity.digest }, `Packed ${result.outputPath}`)
}

export async function extensionList(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifacts = await installer.list()
  await emit(
    context,
    artifacts.map((artifact) => ({ id: artifact.id, version: artifact.version, digest: artifact.digest, targets: artifact.manifest.targets })),
    artifacts.map((artifact) => `${artifact.id}@${artifact.version} ${artifact.digest}`).join('\n') || 'No extensions installed'
  )
}

export async function extensionInspect(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifact = await installer.inspect(context.id as string, context.version as string | undefined)
  if (!artifact) throw new CliError(`Extension not installed: ${context.id}`, 2)
  const desired = await installer.desired()
  const lock = await installer.lock()
  await emit(context, { artifact, desired: desired.extensions[context.id as string], lock: lock.extensions.find((entry) => entry.id === context.id) })
}

export async function extensionEnable(context: CommandContext): Promise<void> {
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

export async function extensionDisable(context: CommandContext): Promise<void> {
  const target = assertOneOf(context.target as string | undefined, EXTENSION_TARGETS, 'target', 'portal')
  const installer = await installerFor(
    rootOf(context),
    context.profile,
    target as 'admin' | 'portal' | 'standalone'
  )
  await installer.disable(context.id as string, target as Realm)
  await emit(context, { disabled: context.id }, `Disabled ${context.id}`)
}

export async function extensionUpgrade(context: CommandContext): Promise<void> {
  const root = rootOf(context)
  const target = assertOneOf(context.target as string | undefined, EXTENSION_TARGETS, 'target', 'portal')
  const installer = await installerFor(root, context.profile, target)
  if (context.source) {
    const acquired = await acquireSource(context)
    try {
      const result = await installSource(installer, acquired)
      await installer.enable({ id: result.artifact.id, version: result.artifact.version })
      await emit(context, { id: result.artifact.id, version: result.artifact.version }, `Installed and enabled ${result.artifact.id}@${result.artifact.version}`)
    } finally {
      await acquired.cleanup().catch(() => undefined)
    }
  } else {
    await installer.enable({ id: context.id as string, version: context.version as string | undefined })
    await emit(context, { id: context.id, version: context.version }, `Enabled ${context.id}`)
  }
}

export async function extensionUninstall(context: CommandContext): Promise<void> {
  const installer = await installerFor(rootOf(context), context.profile)
  const artifact = await installer.inspect(context.id as string, context.version as string | undefined)
  if (!artifact) throw new CliError(`Extension not installed: ${context.id}`, 2)
  await installer.uninstall(artifact.id, artifact.version, artifact.digest)
  await emit(context, { uninstalled: artifact.id, version: artifact.version, dataPreserved: true }, `Uninstalled ${artifact.id}@${artifact.version}; business data preserved.`)
}

export async function extensionPlan(context: CommandContext): Promise<void> {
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

export async function extensionApply(context: CommandContext): Promise<void> {
  const planPath = resolve(context.cwd, context.plan as string)
  const plan = JSON.parse(await readFile(planPath, 'utf8')) as ExtensionPlan
  const installer = await installerFor(rootOf(context), context.profile, plan.target)
  const result = await installer.apply(plan)
  await emit(context, result, `Applied plan: revision ${result.revision}, ${result.actions} actions`)
}

export async function extensionLink(context: CommandContext): Promise<void> {
  if (context.profile === 'prod') throw new CliError('extension link is available only outside the prod profile', 2)
  const target = assertOneOf(context.target as string | undefined, EXTENSION_TARGETS, 'target', 'portal')
  const directory = resolve(context.cwd, context.dir as string)
  const installer = await installerFor(rootOf(context), context.profile, target)
  const result = await installer.installDirectory(directory, { type: 'local', uri: directory })
  await installer.enable({ id: result.artifact.id, version: result.artifact.version, targets: { [target]: true } })
  await emit(context, { linked: directory, id: result.artifact.id, version: result.artifact.version, devOnly: true }, `Linked ${directory} for local development (not for production).`)
}
