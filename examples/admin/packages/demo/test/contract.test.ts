import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const root = fileURLToPath(new URL('..', import.meta.url))

function readYaml<T = Record<string, unknown>>(path: string): T {
  return parse(readFileSync(join(root, path), 'utf8')) as T
}

describe('demo extension contract', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    name: string
    version: string
    exports: Record<string, string>
  }
  const extension = readYaml<{
    id: string
    version: string
    targets: string[]
    backend: { contributions: string; components: Record<string, string> }
    frontend: { modules: Array<{ id: string; package: string; targets: string[] }> }
  }>('extension.yaml')
  const pactor = readYaml<{ id: string; clientEntry: string; sitemap: string }>('pactor.module.json')

  it('ships a backend component, a contribution and a client bundle', () => {
    expect(extension.id).toBe('example.admin.demo')
    expect(extension.version).toBe(pkg.version)
    expect(extension.targets).toEqual(['admin'])
    expect(extension.backend.contributions).toBe('./dist/server/contributions.js')
    expect(extension.backend.components.admin).toBe('./dist/server/component.js')
    expect(pkg.exports['./client']).toBe('./dist-module/client/index.js')
    expect(pkg.exports['./styles.css']).toBe('./dist-module/client/index.css')
  })

  it('keeps the Pactor module identity and entry aligned with the extension', () => {
    expect(pactor.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.id).toBe(extension.id)
    expect(extension.frontend.modules[0]?.package).toBe(pkg.name)
    expect(extension.frontend.modules[0]?.targets).toEqual(['admin'])
    expect(existsSync(join(root, pactor.clientEntry))).toBe(true)
  })

  it('declares every resource code it gates pages and menus with', () => {
    const catalog = readYaml<{
      metadata: { catalogId: string }
      domains: Array<{ modules: Array<{ resources: Array<{ code: string }> }> }>
    }>('resource-catalog.yaml')
    expect(catalog.metadata.catalogId).toBe(extension.id)
    const codes = catalog.domains.flatMap((domain) =>
      domain.modules.flatMap((module) => module.resources.map((resource) => resource.code))
    )
    expect(codes.sort()).toEqual([
      'example.admin.demo.project:list',
      'example.admin.demo.project:read'
    ])
  })

  it('aligns page access, data sources and routes with the mock API', () => {
    const list = readYaml<{
      access?: { resource?: string }
      dataSources?: Record<string, { request?: { url?: string } }>
    }>('src/pages/projects.page.yaml')
    const detail = readYaml<{
      access?: { resource?: string }
      dataSources?: Record<string, { request?: { url?: string } }>
    }>('src/pages/project-detail.page.yaml')
    const sitemap = readYaml<{ pages: Array<{ id: string; path: string }> }>('src/pages/sitemap.yaml')

    expect(list.access?.resource).toBe('example.admin.demo.project:list')
    expect(list.dataSources?.projects?.request?.url).toBe('/api/demo/projects')
    expect(detail.access?.resource).toBe('example.admin.demo.project:read')
    expect(detail.dataSources?.project?.request?.url).toBe(
      '/api/demo/projects/${route.params.projectId}'
    )
    expect(sitemap.pages.map((page) => `${page.id}:${page.path}`)).toEqual([
      'overview:/overview',
      'projects:/projects',
      'project-detail:/projects/:projectId',
      'tenants:/tenants'
    ])
  })
})
