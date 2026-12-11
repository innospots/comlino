import { existsSync,readFileSync } from 'node:fs'
import { dirname,join } from 'node:path'
import { loadApplicationConfig, type AppProfile } from '@comlino/core/config'
import { ArtifactStore,ExtensionInstaller,OperationLog } from '@comlino/extensions'
import { CLI_VERSION } from '../shared/command-context.js'

export async function extensionName(directory: string): Promise<string> {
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
 * success while the lock the server verifies was not written.
 */
export async function installerFor(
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
    config = await loadApplicationConfig({ root: realmRoot, profile: profile as AppProfile })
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
