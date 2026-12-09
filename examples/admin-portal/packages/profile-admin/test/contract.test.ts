import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import {
  ADMIN_PREFERENCE_API,
  ADMIN_PREFERENCE_LIST,
  PROFILE_ADMIN_EXTENSION_ID,
  PROFILE_CORE_EXTENSION_ID
} from '@example/profile-core/contract'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

describe('profile admin package contract', () => {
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
  const pactor = readYaml<{ id: string; clientEntry: string }>('pactor.module.json')

  it('is an admin-only package that depends on core', () => {
    expect(extension.id).toBe(PROFILE_ADMIN_EXTENSION_ID)
    expect(extension.targets).toEqual(['admin'])
    expect(extension.dependencies.extensions[PROFILE_CORE_EXTENSION_ID]).toBe('^0.1.0')
    expect(Object.keys(extension.backend.components)).toEqual(['admin'])
  })

  it('has its own Pactor module and frontend package', () => {
    expect(pactor.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.package).toBe(pkg.name)
    expect(extension.version).toBe(pkg.version)
    expect(existsSync(join(root, pactor.clientEntry))).toBe(true)
  })

  it('keeps page access and data source aligned with the core contract', () => {
    const page = readYaml<{
      access?: { resource?: string }
      dataSources?: Record<string, { request?: { url?: string } }>
    }>('src/pages/preference/preferences.page.yaml')
    expect(page.access?.resource).toBe(ADMIN_PREFERENCE_LIST)
    expect(Object.values(page.dataSources ?? {}).map((source) => source.request?.url)).toContain(
      `${ADMIN_PREFERENCE_API}?page=1&pageSize=50`
    )
  })
})
