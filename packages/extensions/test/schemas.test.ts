import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { extensionSchema } from '../src/manifest/extension.schema.js'
import { resourceDeclarationSchema } from '../src/manifest/resource-declaration.schema.js'
import { validateResourceDeclaration } from '../src/manifest/resource-declaration.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))

function readSchema(name: string): unknown {
  return JSON.parse(readFileSync(`${root}schemas/config/${name}`, 'utf8')) as unknown
}

describe('published JSON schemas', () => {
  it('keeps the extension schema mirror in sync', () => {
    expect(extensionSchema).toEqual(readSchema('extension.schema.json'))
  })

  it('keeps the resource declaration schema mirror in sync', () => {
    expect(resourceDeclarationSchema).toEqual(readSchema('resource-declaration.schema.json'))
  })
})

describe('validateResourceDeclaration', () => {
  const valid = {
    apiVersion: 'comlino.resources/v1',
    kind: 'ResourceCatalog',
    metadata: {
      catalogId: 'example.demo',
      version: '0.1.0',
      displayName: { 'zh-CN': '演示', 'en-US': 'Demo' }
    },
    domains: [
      {
        key: 'demo',
        displayName: { 'zh-CN': '演示', 'en-US': 'Demo' },
        modules: [
          {
            key: 'record',
            displayName: { 'zh-CN': '记录', 'en-US': 'Record' },
            resources: [
              {
                code: 'example.demo.record:list',
                displayName: { 'zh-CN': '记录列表', 'en-US': 'List records' },
                group: 'view'
              }
            ]
          }
        ]
      }
    ]
  }

  it('accepts a schema-valid catalog', () => {
    expect(validateResourceDeclaration(valid)).toEqual({ valid: true, issues: [] })
  })

  it('rejects unknown fields and missing resource groups', () => {
    const invalid = {
      ...valid,
      extra: true,
      domains: [
        {
          ...valid.domains[0],
          modules: [
            {
              ...valid.domains[0]!.modules[0]!,
              resources: [{ code: 'example.demo.record:list', displayName: { en: 'List' } }]
            }
          ]
        }
      ]
    }
    const result = validateResourceDeclaration(invalid)
    expect(result.valid).toBe(false)
    expect(result.issues.length).toBeGreaterThan(0)
  })
})
