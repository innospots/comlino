import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { PROFILE_CORE_EXTENSION_ID } from '../src/contract/index.js'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

describe('profile core contract', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
    files: string[]
  }
  const extension = readYaml<{
    id: string
    version: string
    targets: string[]
    backend: { contributions: string; components: Record<string, string> }
    frontend?: unknown
    persistence?: { migrations: string }
  }>('extension.yaml')

  it('is a shared domain extension with one shared component', () => {
    expect(extension.id).toBe(PROFILE_CORE_EXTENSION_ID)
    expect(extension.targets.sort()).toEqual(['admin', 'portal'])
    expect(Object.keys(extension.backend.components)).toEqual(['shared'])
    expect(extension.frontend).toBeUndefined()
  })

  it('keeps package and manifest versions aligned', () => {
    expect(extension.version).toBe(pkg.version)
  })

  it('ships its component, migrations and i18n', () => {
    for (const path of [
      extension.backend.contributions,
      ...Object.values(extension.backend.components),
      extension.persistence?.migrations ?? '',
      'resources/i18n/zh-CN.json',
      'config/schema.json'
    ]) {
      if (path === '') continue
      expect(existsSync(join(root, path)), path).toBe(true)
    }
    expect(pkg.files).toEqual(expect.arrayContaining(['dist', 'extension.yaml', 'migrations', 'resources']))
  })
})
