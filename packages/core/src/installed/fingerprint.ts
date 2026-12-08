/**
 * Client bundle verification.
 *
 * The frontend bundle embeds module client code at **build time** (remote
 * JavaScript is forbidden by the extension manifest schema), while the backend
 * discovers modules at **runtime** from the artifact store. Those timelines drift
 * as soon as an extension is installed without rebuilding the frontend: the
 * server serves the module's pages and APIs, but the browser bundle has no
 * component to render them.
 *
 * A build writes `comlino-modules.json` next to the bundle. This module holds the
 * pure comparison logic so the build tooling and the server share one definition
 * of "the same module set".
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** One module embedded in the client bundle. */
export interface FingerprintModule {
  id: string
  version: string
  /** Artifact digest for packed modules; absent for plain npm packages. */
  digest?: string
}

/** Manifest written next to the built bundle. */
export interface ClientBundleManifest {
  schemaVersion: '1'
  builtAt: string
  target: string
  modules: FingerprintModule[]
  /** Stable hash over `modules`; the value the server compares. */
  fingerprint: string
}

/** File name written into the bundle output directory. */
export const CLIENT_MANIFEST_FILE = 'comlino-modules.json'

/**
 * Compute a stable fingerprint.
 *
 * Sorted by id and joined with separators that cannot appear in an id, version or
 * digest, so two different module sets cannot collide.
 */
export function fingerprintModules(modules: ReadonlyArray<FingerprintModule>): string {
  const canonical = [...modules]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((module) => `${module.id}@${module.version}#${module.digest ?? ''}`)
    .join('\n')
  return `sha256:${createHash('sha256').update(canonical).digest('hex')}`
}

/** Build the manifest document for one build. */
export function createClientManifest(
  modules: ReadonlyArray<FingerprintModule>,
  target: string
): ClientBundleManifest {
  return {
    schemaVersion: '1',
    builtAt: new Date().toISOString(),
    target,
    modules: [...modules].sort((a, b) => a.id.localeCompare(b.id)),
    fingerprint: fingerprintModules(modules)
  }
}

/**
 * Write the manifest into a build output directory.
 *
 * `closeBundle` can run before anything was emitted (empty or dry build), so the
 * directory is created if missing rather than assumed to exist.
 */
export function writeClientManifest(outDir: string, manifest: ClientBundleManifest): string {
  mkdirSync(outDir, { recursive: true })
  const file = join(outDir, CLIENT_MANIFEST_FILE)
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return file
}

/** Read a bundle manifest; `undefined` when the bundle was never built. */
export function readClientManifest(outDir: string): ClientBundleManifest | undefined {
  const file = join(outDir, CLIENT_MANIFEST_FILE)
  if (!existsSync(file)) return undefined
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as ClientBundleManifest
  } catch {
    return undefined
  }
}

/** One difference between what was built and what is enabled now. */
export interface FingerprintMismatch {
  id: string
  /** `added` = enabled but not built; `removed` = built but no longer enabled. */
  kind: 'added' | 'removed' | 'version' | 'digest'
  built?: string
  enabled?: string
}

/**
 * Compare a bundle manifest against the currently enabled modules.
 *
 * Versions are compared always; digests only when both sides provide one, because
 * a plain npm package has no artifact digest.
 */
export function diffModules(
  built: ReadonlyArray<FingerprintModule>,
  enabled: ReadonlyArray<FingerprintModule>
): FingerprintMismatch[] {
  const builtById = new Map(built.map((module) => [module.id, module]))
  const enabledById = new Map(enabled.map((module) => [module.id, module]))
  const mismatches: FingerprintMismatch[] = []
  for (const [id, module] of enabledById) {
    const wasBuilt = builtById.get(id)
    if (!wasBuilt) {
      mismatches.push({ id, kind: 'added', enabled: module.version })
      continue
    }
    if (wasBuilt.version !== module.version) {
      mismatches.push({ id, kind: 'version', built: wasBuilt.version, enabled: module.version })
      continue
    }
    // A repack keeps the version but changes the bytes, so a differing digest is
    // still a stale bundle.
    if (
      wasBuilt.digest !== undefined &&
      module.digest !== undefined &&
      wasBuilt.digest !== module.digest
    ) {
      mismatches.push({ id, kind: 'digest', built: wasBuilt.digest, enabled: module.digest })
    }
  }
  for (const [id, module] of builtById) {
    if (!enabledById.has(id)) mismatches.push({ id, kind: 'removed', built: module.version })
  }
  return mismatches
}

/** Human-readable, actionable description of a stale bundle. */
export function describeMismatch(
  mismatches: ReadonlyArray<FingerprintMismatch>,
  rebuildCommand: string
): string {
  const lines = mismatches.map((mismatch) => {
    switch (mismatch.kind) {
      case 'added':
        return `  + ${mismatch.id}@${mismatch.enabled} is enabled but missing from the bundle`
      case 'removed':
        return `  - ${mismatch.id}@${mismatch.built} is in the bundle but no longer enabled`
      case 'version':
        return `  ~ ${mismatch.id}: bundle has ${mismatch.built}, ${mismatch.enabled} is enabled`
      case 'digest':
        return `  ~ ${mismatch.id}: artifact changed (bundle ${mismatch.built}, enabled ${mismatch.enabled})`
    }
  })
  return [
    'Client bundle is stale: the frontend was built for a different module set.',
    ...lines,
    `Rebuild the frontend (${rebuildCommand}) and restart.`
  ].join('\n')
}
