import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import {
  CONTACT_API,
  CONTACT_READ,
  PREFERENCE_API,
  PREFERENCE_READ,
  PROFILE_CORE_EXTENSION_ID,
  PROFILE_PORTAL_EXTENSION_ID
} from '@example/profile-core/contract'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

describe('profile portal package contract', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
  }
  const extension = readYaml<{
    id: string
    version: string
    targets: string[]
    dependencies: { extensions: Record<string, string> }
    backend: { contributions: string; components: Record<string, string> }
    frontend: { modules: Array<{ id: string; package: string; targets: string[] }> }
  }>('extension.yaml')
  const pactor = readYaml<{ id: string; yamlRoot: string; clientEntry: string }>('pactor.module.json')

  it('is a portal-only package that depends on core', () => {
    expect(extension.id).toBe(PROFILE_PORTAL_EXTENSION_ID)
    expect(extension.targets).toEqual(['portal'])
    expect(extension.dependencies.extensions[PROFILE_CORE_EXTENSION_ID]).toBe('^0.1.0')
    expect(Object.keys(extension.backend.components)).toEqual(['portal'])
  })

  it('has its own Pactor module and frontend package', () => {
    expect(pactor.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.package).toBe(pkg.name)
    expect(extension.version).toBe(pkg.version)
    expect(existsSync(join(root, pactor.clientEntry))).toBe(true)
  })

  it('keeps page access and data sources aligned with the core contract', () => {
    const sitemap = readYaml<{ pages: Array<{ id: string }> }>('src/pages/sitemap.yaml')
    const expected = new Map([
      ['preferences', { resource: PREFERENCE_READ, url: PREFERENCE_API }],
      ['contacts', { resource: CONTACT_READ, url: CONTACT_API }]
    ])
    expect(new Set(sitemap.pages.map((page) => page.id))).toEqual(new Set(expected.keys()))
    for (const [id, contract] of expected) {
      const page = readYaml<{
        access?: { resource?: string }
        dataSources?: Record<string, { request?: { url?: string } }>
      }>(`src/pages/${id === 'preferences' ? 'preference' : 'contact'}/${id}.page.yaml`)
      expect(page.access?.resource).toBe(contract.resource)
      expect(Object.values(page.dataSources ?? {}).map((source) => source.request?.url)).toContain(contract.url)
    }
  })
})
