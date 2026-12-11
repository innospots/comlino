import { readFile,stat } from 'node:fs/promises'
import { join,resolve } from 'node:path'
import { diagnoseExtension,packExtension,validateExtensionDirectory,type ExtensionPlan } from '@comlino/extensions'
import type { Realm } from '@comlino/base'
import { CliError,type CommandContext,emit,rootOf,assertOneOf,write } from '../shared/command-context.js'
import { installerFor } from './installer.js'

const EXTENSION_TARGETS = ['admin', 'portal', 'standalone'] as const

export async function extensionInstall(context: CommandContext): Promise<void> {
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

export async function extensionValidate(context: CommandContext): Promise<void> {
  const path = resolve(context.cwd, context.path as string)
  const result = await diagnoseExtension(path)
  await emit(context, result, result.valid ? `Extension is valid: ${result.extensionId}@${result.version}` : result.issues.map((issue) => `${issue.severity}: ${issue.message}`).join('\n'))
  if (!result.valid) process.exitCode = 4
}

export async function extensionPack(context: CommandContext): Promise<void> {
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
  const directory = resolve(context.cwd, context.dir as string)
  const installer = await installerFor(rootOf(context), context.profile)
  const result = await installer.installDirectory(directory, { type: 'local', uri: directory })
  await installer.enable({ id: result.artifact.id, version: result.artifact.version, targets: { portal: true } })
  await emit(context, { linked: directory, id: result.artifact.id, version: result.artifact.version, devOnly: true }, `Linked ${directory} for local development (not for production).`)
}
