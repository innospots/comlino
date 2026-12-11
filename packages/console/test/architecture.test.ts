import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const srcRoot = join(packageRoot, 'src')
const realmRoots = ['admin', 'portal'].map((realm) => join(packageRoot, '..', realm, 'src'))

/**
 * Code-standard gates for `@comlino/console`.
 *
 * These encode [code-standards.md](../../../skills/cml-check/references/code-standards.md)
 * so the refactor cannot silently regress: business code is feature-first, server
 * layers are `<feature>/{domain,repository,service}`. HTTP routes live in Admin and Portal.
 */

/** Directories that are not business features (package-wide composition). */
const NON_FEATURE = new Set([
  'index.ts',
  'capabilities.ts',
  'component.ts',
  'contracts.ts',
  'preset.ts',
  'shared',
  // Compatibility subpath: re-exports an entity owned by `tenant`.
  'membership'
])

function walk(directory: string): string[] {
  const result: string[] = []
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    if (statSync(path).isDirectory()) result.push(...walk(path))
    else if (path.endsWith('.ts')) result.push(path)
  }
  return result
}

function source(path: string): string {
  return readFileSync(path, 'utf8')
}

function featureDirs(): string[] {
  return readdirSync(srcRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

describe('console follows the feature-first standard', () => {
  it('keeps HTTP endpoint definitions and request schemas in the realms', () => {
    expect(walk(srcRoot).filter((path) =>
      path.endsWith('.endpoint.ts') || path.endsWith('endpoints.ts') || path.includes('/domain/request/')
    )).toEqual([])
  })

  it('gives every feature the fixed server layers', () => {
    const missing: string[] = []
    for (const feature of featureDirs()) {
      if (NON_FEATURE.has(feature)) continue
      const root = join(srcRoot, feature)
      for (const layer of ['domain', 'service']) {
        const target = join(root, layer)
        let ok = false
        try {
          ok = statSync(target).isDirectory()
        } catch {
          ok = false
        }
        if (!ok) missing.push(`${feature}/${layer}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('places entities under <feature>/domain/entity/ with one class per file', () => {
    const problems: string[] = []
    for (const feature of featureDirs()) {
      if (NON_FEATURE.has(feature)) continue
      const entityDir = join(srcRoot, feature, 'domain', 'entity')
      let files: string[] = []
      try {
        files = walk(entityDir)
      } catch {
        continue
      }
      for (const file of files) {
        const text = source(file)
        const declared = (text.match(/^export (?:abstract )?class \w+/gm) ?? []).length
        // One concrete class per file; a shared abstract base may accompany it,
        // which is why the bound is "at most one concrete export".
        const concrete = (text.match(/^export class \w+/gm) ?? []).length
        if (concrete > 1) {
          problems.push(`${relative(srcRoot, file)} declares ${concrete} exported classes (declared=${declared})`)
        }
      }
    }
    expect(problems).toEqual([])
  })

  it('keeps Admin and Portal packages independent', () => {
    const [adminRoot, portalRoot] = realmRoots
    const forbidden = [
      [adminRoot, '@comlino/portal'],
      [portalRoot, '@comlino/admin']
    ] as const
    const problems = forbidden.flatMap(([root, specifier]) =>
      walk(root!)
        .filter((file) => source(file).includes(specifier))
        .map((file) => `${relative(root!, file)} imports ${specifier}`)
    )
    expect(problems).toEqual([])
  })

  it('registers exactly one route per endpoint file', () => {
    const endpoints = realmRoots.flatMap(walk).filter((path) => path.endsWith('.endpoint.ts'))
    expect(endpoints.length).toBeGreaterThan(0)
    const problems = endpoints.filter((file) => (source(file).match(/api\.register\(/g) ?? []).length !== 1)
    expect(problems).toEqual([])
  })

  it('keeps index.ts re-export only', () => {
    const problems: string[] = []
    for (const file of walk(srcRoot)) {
      if (!file.endsWith('index.ts')) continue
      // Strip comments/blank lines; every remaining line must be an import type or re-export.
      const lines = source(file)
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '' && !line.startsWith('*') && !line.startsWith('/*') && !line.startsWith('//') && line !== '*/')
      for (const line of lines) {
        const ok =
          line.startsWith('export * from') ||
          line.startsWith('export type {') ||
          line.startsWith('export {') ||
          line.startsWith('}') ||
          line === ');' ||
          /^[A-Za-z0-9_$,\s]+$/.test(line)
        if (!ok) problems.push(`${relative(srcRoot, file)}: ${line}`)
      }
    }
    expect(problems).toEqual([])
  })

  it('keeps request JSON Schemas out of endpoint files', () => {
    const endpoints = realmRoots.flatMap(walk).filter((path) => path.includes('/endpoint/'))
    expect(endpoints.filter((file) => source(file).includes("type: 'object'"))).toEqual([])
  })
})
