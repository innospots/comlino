/**
 * Installed package resolution.
 *
 * `require.resolve('<pkg>/package.json')` fails with
 * `ERR_PACKAGE_PATH_NOT_EXPORTED` for any package that declares an `exports` map
 * without exposing `./package.json` — exactly how packed Pactor modules look:
 *
 * ```json
 * { "exports": { "./manifest": "...", "./client": "..." } }
 * ```
 *
 * Those packages are still legitimately installed, so resolution falls back to
 * walking `node_modules` upward from the application root. Both the web host
 * (runtime module loading) and the frontend build tooling use this, so the
 * fallback lives in one place.
 */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

/** Create a `require` anchored at an application root. */
export function requireFromApplication(root: string): NodeJS.Require {
  return createRequire(join(root, 'package.json'))
}

/**
 * Resolve an installed package's directory.
 *
 * Resolution first tries `require.resolve`, then walks `node_modules` upward —
 * the walk is needed because `require.resolve('<pkg>/package.json')` throws
 * `ERR_PACKAGE_PATH_NOT_EXPORTED` for packages whose `exports` map hides
 * `./package.json` (every packed Pactor module).
 *
 * The result is **realpath-resolved**. Workspace installers (pnpm, npm
 * workspaces) link workspace packages into `node_modules` as symlinks; the
 * resource loader rejects symlinked roots on purpose, so returning the link
 * path would make a legitimately linked package unusable.
 *
 * @param name Package name (`profile-ui`, `@scope/pkg`).
 * @param options.appRoot Application root; the walk starts here.
 * @param options.requireFromApp Optional pre-created require (reuse across calls).
 * @returns Absolute real package directory, or `undefined` when not installed.
 */
export function resolveInstalledPackage(
  name: string,
  options: { appRoot: string; requireFromApp?: NodeJS.Require }
): string | undefined {
  const requireFromApp = options.requireFromApp ?? requireFromApplication(options.appRoot)
  try {
    return realpathSync(dirname(requireFromApp.resolve(`${name}/package.json`)))
  } catch {
    // Fall through: hidden by `exports`, or not resolvable from the app root
    // (e.g. hoisted elsewhere in a workspace).
  }
  let current = resolve(options.appRoot)
  for (;;) {
    const candidate = join(current, 'node_modules', name, 'package.json')
    if (existsSync(candidate)) return realpathSync(dirname(candidate))
    const parent = dirname(current)
    if (parent === current) return undefined
    current = parent
  }
}

/** Client bundle fingerprinting is build-server shared logic. */
export * from './fingerprint.js'
