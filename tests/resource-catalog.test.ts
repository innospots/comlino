import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { ADMIN_RESOURCES } from '../packages/admin/src/resources.js'
import { PORTAL_RESOURCES } from '../packages/portal/src/resources.js'

const root = fileURLToPath(new URL('..', import.meta.url))

interface Declaration {
  metadata: { catalogId: string }
  domains: Array<{ modules: Array<{ resources: Array<{ code: string; displayName: Record<string, string> }> }> }>
}

function read(path: string): Declaration {
  return parse(readFileSync(join(root, path), 'utf8')) as Declaration
}

describe('built-in resource catalogs', () => {
  it.each([
    ['packages/admin/resource-catalog.yaml', 'comlino.admin', ADMIN_RESOURCES],
    ['packages/portal/resource-catalog.yaml', 'comlino.portal', PORTAL_RESOURCES]
  ] as const)('%s covers every declared resource with zh/en names', (path, catalogId, resources) => {
    const declaration = read(path)
    expect(declaration.metadata.catalogId).toBe(catalogId)
    const entries = declaration.domains.flatMap((domain) =>
      domain.modules.flatMap((module) => module.resources)
    )
    expect(entries.map((entry) => entry.code).sort()).toEqual(resources.map((resource) => resource.code).sort())
    for (const entry of entries) {
      expect(entry.displayName['zh-CN'], `${entry.code} zh-CN`).toBeTruthy()
      expect(entry.displayName['en-US'], `${entry.code} en-US`).toBeTruthy()
    }
  })
})
