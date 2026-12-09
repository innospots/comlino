import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

describe('workbench DSL-only module contract', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
  }
  const extension = readYaml<{
    id: string
    version: string
    targets: string[]
    backend?: unknown
    frontend: { modules: Array<{ id: string; package: string; targets: string[] }> }
  }>('extension.yaml')
  const pactor = readYaml<{ id: string; yamlRoot: string; clientEntry?: string }>('pactor.module.json')

  it('is a UI-only extension with no backend component', () => {
    expect(extension.backend).toBeUndefined()
    expect(extension.targets).toEqual(['portal'])
  })

  it('uses one identity for extension, Pactor module and npm package', () => {
    expect(extension.id).toBe('example.workbench')
    expect(pactor.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.package).toBe(pkg.name)
    expect(extension.version).toBe(pkg.version)
  })

  it('declares no client entry and ships the DSL pages it lists', () => {
    expect(pactor.clientEntry).toBeUndefined()
    const sitemap = readYaml<{ pages: Array<{ id: string }> }>('src/pages/sitemap.yaml')
    expect(sitemap.pages.map((page) => page.id)).toEqual(['dashboard'])
    expect(existsSync(join(root, 'src', 'pages', 'dashboard.page.yaml'))).toBe(true)
  })
})
