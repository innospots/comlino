import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const packagesRoot = join(root, 'packages')

function filesUnder(directory: string, suffix = '.ts'): string[] {
  const result: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.isFile() && path.endsWith(suffix)) result.push(path)
    }
  }
  walk(directory)
  return result
}

function importsOf(path: string): string[] {
  const text = readFileSync(path, 'utf8')
  return [...text.matchAll(/(?:from\s+|import\s*)['"]([^'"]+)['"]/g)].map((match) => match[1]!)
}

describe('package layer boundaries', () => {
  it('keeps profile-core free of HTTP and realm adapters', () => {
    const core = join(packagesRoot, 'profile-core', 'src')
    for (const path of filesUnder(core)) {
      const imports = importsOf(path)
      expect(imports.includes('@comlino/service'), path).toBe(false)
      expect(
        imports.some(
          (specifier) => specifier === '@example/profile-portal' || specifier === '@example/profile-admin'
        ),
        path
      ).toBe(false)
    }
    expect(filesUnder(core).filter((path) => path.endsWith('.endpoint.ts'))).toEqual([])
  })

  it('does not mix portal and admin packages', () => {
    for (const [name, forbidden] of [
      ['profile-portal', 'profile-admin'],
      ['profile-admin', 'profile-portal']
    ] as const) {
      for (const path of filesUnder(join(packagesRoot, name, 'src'))) {
        expect(
          importsOf(path).some(
            (specifier) => specifier === `@example/${forbidden}` || specifier.startsWith(`../${forbidden}/`)
          ),
          path
        ).toBe(false)
      }
    }
  })

  it('keeps every endpoint in its feature folder with one handler per file', () => {
    for (const name of ['profile-portal', 'profile-admin']) {
      const server = join(packagesRoot, name, 'src', 'server')
      expect(existsSync(join(server, 'endpoints'))).toBe(false)
      const endpoints = filesUnder(server).filter((path) => path.endsWith('.endpoint.ts'))
      expect(endpoints.length).toBeGreaterThan(0)
      for (const endpoint of endpoints) {
        const source = readFileSync(endpoint, 'utf8')
        expect(source.match(/api\.register\(/g)?.length ?? 0, endpoint).toBe(1)
        const feature = endpoint.slice(server.length + 1).split('/')[0]!
        expect(existsSync(join(server, feature, 'endpoint')), `${feature}/endpoint`).toBe(true)
        expect(existsSync(join(server, feature, 'domain', 'request')), `${feature}/domain/request`).toBe(true)
        expect(existsSync(join(server, feature, 'domain', 'vo')), `${feature}/domain/vo`).toBe(true)
        expect(existsSync(join(server, feature, 'mapper')), `${feature}/mapper`).toBe(true)
      }
    }
  })

  it('keeps portal and admin components dependent on the core service key', () => {
    for (const name of ['profile-portal', 'profile-admin']) {
      const component = readFileSync(join(packagesRoot, name, 'src', 'server', 'component.ts'), 'utf8')
      expect(component).toContain("inject = ['api', 'profile']")
      expect(component).not.toContain("get('database')")
    }
  })

  it('imports React in client components for the classic JSX transform', () => {
    for (const name of ['profile-portal', 'profile-admin']) {
      for (const path of filesUnder(join(packagesRoot, name, 'src', 'client'), '.tsx')) {
        const text = readFileSync(path, 'utf8')
        if (!text.includes('<')) continue
        expect(/import\s+React\s+from\s+['"]react['"]/.test(text), path).toBe(true)
      }
    }
  })

  it('keeps the core package free of frontend and page resources', () => {
    const core = join(packagesRoot, 'profile-core')
    expect(existsSync(join(core, 'src', 'client'))).toBe(false)
    expect(existsSync(join(core, 'src', 'pages'))).toBe(false)
  })

  it('organizes core by business feature, then by technical layer', () => {
    const core = join(packagesRoot, 'profile-core', 'src')
    expect(existsSync(join(core, 'domains'))).toBe(false)
    expect(existsSync(join(core, 'entities'))).toBe(false)
    expect(existsSync(join(core, 'repositories'))).toBe(false)
    expect(existsSync(join(core, 'services'))).toBe(false)
    for (const feature of ['preference', 'contact']) {
      expect(existsSync(join(core, feature, 'domain')), `${feature}/domain`).toBe(true)
      expect(existsSync(join(core, feature, 'repository')), `${feature}/repository`).toBe(true)
      expect(existsSync(join(core, feature, 'service')), `${feature}/service`).toBe(true)
      for (const layer of ['entity', 'model', 'request']) {
        expect(existsSync(join(core, feature, 'domain', layer)), `${feature}/domain/${layer}`).toBe(true)
      }
    }
  })
})
