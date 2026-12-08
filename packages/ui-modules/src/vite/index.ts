/**
 * Vite plugin generating `virtual:comlino-modules`.
 *
 * Modules are imported **statically at build time** from their installed
 * packages. Nothing is fetched remotely, so the browser never loads arbitrary
 * code — the same constraint that governs the extension manifest.
 *
 * Generated module shape:
 *
 * ```ts
 * import 'profile/styles.css'                        // side effect, when declared
 * import { extensions as ext_0 } from 'profile/client'
 * export const moduleExtensions = { 'pactor-app-profile': ext_0 }
 * ```
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  discoverFrontendModules,
  type DiscoverOptions,
  type ResolvedFrontendModule
} from '../discover.js'

/** Virtual module id as written by application code. */
export const VIRTUAL_MODULE_ID = 'virtual:comlino-modules'

const RESOLVED_ID = `\0${VIRTUAL_MODULE_ID}`

/** Options for {@link comlinoModules}. */
export interface ComlinoModulesOptions
  extends Omit<DiscoverOptions, 'root' | 'onWarning' | 'target'> {
  /** Application root; defaults to Vite's `root` config. */
  root?: string
  /** Realm whose `frontend.modules[].targets` must match; defaults to `portal`. */
  target?: DiscoverOptions['target']
  /** Print the resolved module table during build. */
  verbose?: boolean
  /** Non-fatal findings sink; defaults to `console.warn`. */
  onWarning?: (message: string) => void
}

/** Minimal Vite plugin surface; avoids a hard type dependency on Vite. */
export interface VitePluginLike {
  name: string
  enforce?: 'pre' | 'post'
  configResolved?: (config: { root: string; command: string }) => void
  resolveId?: (id: string) => string | undefined
  load?: (id: string) => Promise<string | undefined> | string | undefined
  buildStart?: () => void
}

/** Result of one resolution pass, exposed for tooling and tests. */
export interface GeneratedModulesCode {
  code: string
  modules: ResolvedFrontendModule[]
}

/**
 * Read `config/application.<profile>.yaml` for `web.modules`.
 *
 * Build tooling has no started application, so the module list is read from the
 * same configuration file the server uses. A missing or unparsable config is not
 * fatal: explicit options still work.
 */
export function readConfiguredModules(root: string, profile = 'dev'): string[] {
  const candidates = [
    join(root, 'config', `application.${profile}.yaml`),
    join(root, 'config', 'application.dev.yaml'),
    join(root, 'config', 'application.yaml')
  ]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    let text: string
    try {
      text = readFileSync(file, 'utf8')
    } catch {
      continue
    }
    // `modules: ['a', 'b']` inline form.
    const inline = /^\s*modules:\s*\[([^\]]*)\]/m.exec(text)
    if (inline?.[1] !== undefined) {
      return [...inline[1].matchAll(/['"]([^'"]+)['"]/g)]
        .map((entry) => entry[1])
        .filter((entry): entry is string => entry !== undefined && entry !== '')
    }
    // `modules:` block form with `- name` items, scoped to the `web:` section.
    const web = /^web:[ \t]*$([\s\S]*?)(?=^\S|\Z)/m.exec(text)
    const block = web?.[1] ? /^[ \t]+modules:[ \t]*\n((?:[ \t]+-[ \t]*.+\n)+)/m.exec(web[1]) : null
    if (block?.[1]) {
      return [...block[1].matchAll(/^[ \t]+-[ \t]*['"]?([^'"\s]+)['"]?/gm)]
        .map((entry) => entry[1])
        .filter((entry): entry is string => entry !== undefined && entry !== '')
    }
  }
  return []
}

/**
 * Generate the virtual module source from a resolved module list.
 *
 * Exported for tests and pipelines that emit the module themselves: the output
 * is plain ESM with no host-specific syntax.
 */
export function generateModulesCode(modules: ResolvedFrontendModule[]): GeneratedModulesCode {
  const lines: string[] = []
  modules.forEach((module, index) => {
    if (module.styleSpecifier) lines.push(`import ${JSON.stringify(module.styleSpecifier)}`)
    lines.push(`import { extensions as ext_${index} } from ${JSON.stringify(module.clientSpecifier)}`)
  })
  const table = modules.map((module, index) => `  ${JSON.stringify(module.id)}: ext_${index}`).join(',\n')
  lines.push('')
  lines.push('/** Resolved Pactor modules and their client extension bundles. */')
  lines.push(`export const moduleExtensions = {${table ? `\n${table}\n` : ''}}`)
  lines.push('')
  lines.push('/** Module manifest metadata (id/version/package) for diagnostics. */')
  lines.push(
    `export const moduleManifests = ${JSON.stringify(
      modules.map((module) => ({ id: module.id, version: module.version, package: module.packageName })),
      null,
      2
    )}`
  )
  return { code: `${lines.join('\n')}\n`, modules }
}

/**
 * Vite plugin: resolves `virtual:comlino-modules` to a static import table of
 * every installed frontend module for the current target.
 */
export function comlinoModules(options: ComlinoModulesOptions = {}): VitePluginLike {
  let appRoot = options.root
  let cached: GeneratedModulesCode | undefined
  const warn = options.onWarning ?? ((message: string) => console.warn(`[@comlino/ui-modules] ${message}`))
  return {
    name: 'comlino-modules',
    enforce: 'pre',
    configResolved(config): void {
      appRoot ??= config.root
    },
    buildStart(): void {
      // Re-resolve per build so a changed module set is picked up in watch mode.
      cached = undefined
    },
    resolveId(id: string): string | undefined {
      return id === VIRTUAL_MODULE_ID ? RESOLVED_ID : undefined
    },
    async load(id: string): Promise<string | undefined> {
      if (id !== RESOLVED_ID) return undefined
      if (!appRoot) throw new Error('comlinoModules() could not determine the application root')
      cached ??= generateModulesCode(
        await discoverFrontendModules({
          root: appRoot,
          target: options.target ?? 'portal',
          modules: options.modules ?? readConfiguredModules(appRoot),
          ...(options.overrides !== undefined ? { overrides: options.overrides } : {}),
          ...(options.skipExtensions !== undefined ? { skipExtensions: options.skipExtensions } : {}),
          onWarning: warn
        })
      )
      if (options.verbose) {
        console.log(
          `[@comlino/ui-modules] ${cached.modules.length} module(s): ${cached.modules
            .map((module) => `${module.id}@${module.version}`)
            .join(', ')}`
        )
      }
      return cached.code
    }
  }
}
