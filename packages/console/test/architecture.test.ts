import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))
const srcRoot = join(packageRoot, 'src')

/**
 * Code-standard gates for `@comlino/console`.
 *
 * These encode [code-standards.md](../../../skills/cml-check/references/code-standards.md)
 * so the refactor cannot silently regress: business code is feature-first, server
 * layers are `<feature>/{domain,repository,service,endpoint}`, one file has one
 * primary export, and one endpoint file registers exactly one route.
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
  it('has no root-level endpoints.ts bucket', () => {
    // One route per file under `<feature>/endpoint/`; a single aggregator file is
    // the anti-pattern this package is being migrated away from.
    expect(walk(srcRoot).some((path) => path.endsWith(join('src', 'endpoints.ts')))).toBe(false)
  })

  it('gives every feature the fixed server layers', () => {
    const missing: string[] = []
    for (const feature of featureDirs()) {
      if (NON_FEATURE.has(feature)) continue
      const root = join(srcRoot, feature)
      for (const layer of ['domain', 'service', 'endpoint']) {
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

  it('registers exactly one route per endpoint file', () => {
    const problems: string[] = []
    for (const feature of featureDirs()) {
      if (NON_FEATURE.has(feature)) continue
      const endpointRoot = join(srcRoot, feature, 'endpoint')
      let files: string[] = []
      try {
        files = walk(endpointRoot)
      } catch {
        continue
      }
      for (const file of files) {
        if (file.endsWith('.endpoint.ts') === false) continue
        const count = (source(file).match(/api\.register\(/g) ?? []).length
        if (count !== 1) problems.push(`${relative(srcRoot, file)} registers ${count} routes`)
      }
    }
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
    const problems: string[] = []
    for (const feature of featureDirs()) {
      if (NON_FEATURE.has(feature)) continue
      const endpointRoot = join(srcRoot, feature, 'endpoint')
      let files: string[] = []
      try {
        files = walk(endpointRoot)
      } catch {
        continue
      }
      for (const file of files) {
        if (source(file).includes("type: 'object'")) problems.push(relative(srcRoot, file))
      }
    }
    expect(problems).toEqual([])
  })
})
