import { join } from 'node:path'
import { CLIENT_MANIFEST_FILE, describeMismatch, diffModules, readClientManifest } from '@comlino/core/installed'

/**
 * Fail closed when the built client bundle does not match the served modules.
 *
 * Exported for tests: this is the guard that turns a silent "module installed but
 * frontend not rebuilt" situation into a startup error.
 *
 * `digests` maps module id to the artifact digest currently installed. Without
 * them a repack at the same version would pass the check while shipping different
 * bytes to the browser.
 */
export function assertClientBundleFresh(
  clientRoot: string,
  servedModules: ReadonlyArray<{ id: string; version: string }>,
  appRoot: string,
  digests: ReadonlyMap<string, string> = new Map()
): void {
  const manifest = readClientManifest(clientRoot)
  if (manifest === undefined) {
    throw new Error(
      `Client bundle manifest is missing: ${join(clientRoot, CLIENT_MANIFEST_FILE)}. ` +
        'Build the frontend before starting a server that serves it.'
    )
  }
  // Only packed modules carry a version the bundle records; entries without a
  // resolved version are skipped rather than reported as stale.
  const enabled = servedModules
    .filter((module) => module.version !== '0.0.0')
    .map((module) => ({
      id: module.id,
      version: module.version,
      ...(digests.get(module.id) !== undefined ? { digest: digests.get(module.id)! } : {})
    }))
  const mismatches = diffModules(manifest.modules, enabled)
  if (mismatches.length === 0) return
  throw new Error(
    describeMismatch(mismatches, `"pnpm build" in ${appRoot}`)
  )
}
