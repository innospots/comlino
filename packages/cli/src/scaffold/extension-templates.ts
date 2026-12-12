/**
 * File templates for `comlino generate extension`.
 *
 * The generated package is a complete vertical slice: a server feature split by
 * domain/service/endpoint, a client feature with a custom component, and a page
 * that wires the component to the endpoint. All templates are plain strings so the
 * generator stays deterministic and testable.
 */

export interface ExtensionTemplateInput {
  /** Reverse-domain extension id. */
  id: string
  /** Last id segment; used for route/resource prefixes. */
  short: string
  /** Feature name; `record` by default. */
  feature: string
  /** PascalCase feature class prefix. */
  className: string
  /** Resource code for the list endpoint. */
  resource: string
  /** API path for the list endpoint. */
  apiPath: string
}

const target = 'portal'

function serverTemplate(input: ExtensionTemplateInput): string {
  const { id, feature } = input
  return `import type { Context } from 'cordis'
import ${feature}Component from './${feature}/component.js'

/**
 * Extension entry for the ${id} package.
 *
 * The manifest points one component entry at each target realm. Keep this file as a
 * composition root: each feature owns its service lifecycle and endpoints in
 * \`src/server/<feature>/component.ts\`.
 */
export default function component(context: Context): void {
  ${feature}Component(context)
}

component.inject = ['api']
`
}

function contributionsTemplate(input: ExtensionTemplateInput): string {
  const { id, resource } = input
  return `import type { ContributionRegistrar } from '@comlino/core/runtime'

/** Start-phase declarations only: no DB, timers or external side effects. */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources([
    { code: '${resource}', labelKey: '${id}.record.list', scope: 'tenant', targets: ['${target}'] }
  ])
  registrar.messages('${id}', './resources/i18n')
  registrar.migrations('./migrations')
}
`
}

function requestAuthorizationTemplate(): string {
  return `import { AuthorizationError, type AuthorizationContext } from '@comlino/base'
import type { RouteRequest } from '@comlino/service'

/** Resolve the authenticated context or fail with the framework auth error. */
export function requireAuthorization(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}
`
}

function featureTemplates(input: ExtensionTemplateInput): Record<string, string> {
  const { id, short, feature, className, resource, apiPath } = input
  const base = `src/server/${feature}`
  return {
    [`${base}/${feature}.constants.ts`]: `/** Mock API base path owned by the ${id} extension. */
export const ${feature.toUpperCase()}_API = '${apiPath}'

/** Resource required to list ${feature}s. */
export const ${feature.toUpperCase()}_LIST_RESOURCE = '${resource}'

/** Default page size of the ${feature} list. */
export const DEFAULT_${feature.toUpperCase()}_PAGE_SIZE = 20

/** Maximum page size accepted by the ${feature} list. */
export const MAX_${feature.toUpperCase()}_PAGE_SIZE = 100
`,
    [`${base}/domain/model/${feature}.model.ts`]: `/** Lifecycle state of a ${feature}. */
export type ${className}Status = 'active' | 'archived'

/** ${className} read model owned by the service layer. */
export interface ${className}Model {
  ${feature}Id: string
  title: string
  status: ${className}Status
  updatedAt: string
}
`,
    [`${base}/domain/model/${feature}-page.model.ts`]: `import type { ${className}Model } from './${feature}.model.js'

/** One filtered page of ${feature}s. */
export interface ${className}PageModel {
  items: ${className}Model[]
  total: number
  page: number
  pageSize: number
}
`,
    [`${base}/domain/request/${feature}-list.query.ts`]: `/** Query accepted by the ${feature} list endpoint. */
export interface ${className}ListQuery {
  page?: number
  pageSize?: number
}
`,
    [`${base}/domain/request/${feature}-list.schema.ts`]: `/** JSON Schema for the ${feature} list query. */
export const ${feature.toUpperCase()}_LIST_SCHEMA = {
  type: 'object',
  properties: {
    // Query values arrive as strings; the handler parses and clamps them.
    page: { type: 'string', pattern: '^[0-9]+$' },
    pageSize: { type: 'string', pattern: '^[0-9]+$' }
  },
  additionalProperties: false
} as const
`,
    [`${base}/domain/vo/${feature}.vo.ts`]: `import type { ${className}Status } from '../model/${feature}.model.js'

/** Safe ${feature} fields exposed by the API. */
export interface ${className}Vo {
  ${feature}Id: string
  title: string
  status: ${className}Status
  updatedAt: string
}
`,
    [`${base}/domain/vo/${feature}-page.vo.ts`]: `import type { ${className}Vo } from './${feature}.vo.js'

/** Paginated ${feature} response. */
export interface ${className}PageVo {
  items: ${className}Vo[]
  total: number
  page: number
  pageSize: number
}
`,
    [`${base}/mapper/${feature}.mapper.ts`]: `import type { ${className}Model } from '../domain/model/${feature}.model.js'
import type { ${className}PageModel } from '../domain/model/${feature}-page.model.js'
import type { ${className}PageVo } from '../domain/vo/${feature}-page.vo.js'
import type { ${className}Vo } from '../domain/vo/${feature}.vo.js'

/** Model -> transport VO. */
export function to${className}Vo(model: ${className}Model): ${className}Vo {
  return {
    ${feature}Id: model.${feature}Id,
    title: model.title,
    status: model.status,
    updatedAt: model.updatedAt
  }
}

/** Page model -> page VO. */
export function to${className}PageVo(model: ${className}PageModel): ${className}PageVo {
  return {
    items: model.items.map(to${className}Vo),
    total: model.total,
    page: model.page,
    pageSize: model.pageSize
  }
}
`,
    [`${base}/service/${feature}.service.ts`]: `import type { ${className}Model } from '../domain/model/${feature}.model.js'
import type { ${className}PageModel } from '../domain/model/${feature}-page.model.js'

/** Filter accepted by {@link ${className}Service.list}. */
export interface ${className}ListFilter {
  page: number
  pageSize: number
}

/**
 * In-memory ${feature} service.
 *
 * Replace this fixture-backed implementation with a scoped repository-backed
 * service when the feature owns persistent data. The endpoint contract does not
 * change when it does.
 */
export class ${className}Service {
  private readonly records: readonly ${className}Model[]

  constructor(records: readonly ${className}Model[] = ${feature.toUpperCase()}_FIXTURES) {
    this.records = records
  }

  list(filter: ${className}ListFilter): ${className}PageModel {
    const start = (filter.page - 1) * filter.pageSize
    return {
      items: this.records.slice(start, start + filter.pageSize),
      total: this.records.length,
      page: filter.page,
      pageSize: filter.pageSize
    }
  }
}

const ${feature.toUpperCase()}_FIXTURES: readonly ${className}Model[] = [
  {
    ${feature}Id: '${short}-1001',
    title: '${className} example',
    status: 'active',
    updatedAt: '2026-01-01T00:00:00.000Z'
  },
  {
    ${feature}Id: '${short}-1002',
    title: '${className} archived example',
    status: 'archived',
    updatedAt: '2026-01-02T00:00:00.000Z'
  }
]
`,
    [`${base}/endpoint/list-${feature}s.endpoint.ts`]: `import type { Context } from 'cordis'
import type { ApiRegistry } from '@comlino/service'
import type { ${className}Service } from '../service/${feature}.service.js'
import type { ${className}ListQuery } from '../domain/request/${feature}-list.query.js'
import { ${feature.toUpperCase()}_LIST_SCHEMA } from '../domain/request/${feature}-list.schema.js'
import { to${className}PageVo } from '../mapper/${feature}.mapper.js'
import {
  DEFAULT_${feature.toUpperCase()}_PAGE_SIZE,
  MAX_${feature.toUpperCase()}_PAGE_SIZE,
  ${feature.toUpperCase()}_API,
  ${feature.toUpperCase()}_LIST_RESOURCE
} from '../${feature}.constants.js'
import { requireAuthorization } from '../../shared/request-authorization.js'

/** List ${feature}s with pagination. */
export function registerList${className}sEndpoint(context: Context, ${feature}s: ${className}Service): void {
  const api = context.get('api') as ApiRegistry

  api.register({
    id: '${id}.${feature}.list',
    method: 'GET',
    summary: 'List ${feature}s',
    tags: ['${short}/${feature}s'],
    path: ${feature.toUpperCase()}_API,
    access: { type: 'resource', resource: ${feature.toUpperCase()}_LIST_RESOURCE, scope: 'tenant' },
    schema: { querystring: ${feature.toUpperCase()}_LIST_SCHEMA },
    handler: (request) => {
      requireAuthorization(request)
      const query = (request.query ?? {}) as ${className}ListQuery
      const page = Math.max(1, Number(query.page ?? 1))
      const pageSize = Math.min(
        MAX_${feature.toUpperCase()}_PAGE_SIZE,
        Math.max(1, Number(query.pageSize ?? DEFAULT_${feature.toUpperCase()}_PAGE_SIZE))
      )
      return to${className}PageVo(${feature}s.list({ page, pageSize }))
    }
  })
}
`,
    [`${base}/endpoint/register-${feature}-endpoints.ts`]: `import type { Context } from 'cordis'
import type { ${className}Service } from '../service/${feature}.service.js'
import { registerList${className}sEndpoint } from './list-${feature}s.endpoint.js'

/** Register every endpoint owned by the ${feature} feature. */
export function register${className}Endpoints(context: Context, ${feature}s: ${className}Service): void {
  registerList${className}sEndpoint(context, ${feature}s)
}
`,
    [`${base}/component.ts`]: `import type { Context } from 'cordis'
import { register${className}Endpoints } from './endpoint/register-${feature}-endpoints.js'
import { ${className}Service } from './service/${feature}.service.js'

/**
 * ${className} feature component.
 *
 * Owns the feature's service lifecycle and endpoint registration. The extension
 * entry (\`src/server/component.ts\`) composes feature components; add one such
 * component per domain instead of growing a single global component.
 */
export default function component(context: Context): void {
  const ${feature}s = new ${className}Service()
  register${className}Endpoints(context, ${feature}s)
}

component.inject = ['api']
`,
    [`${base}/index.ts`]: `export { default as ${feature}Component } from './component.js'
export * from './domain/model/${feature}.model.js'
export * from './domain/model/${feature}-page.model.js'
export * from './domain/request/${feature}-list.query.js'
export * from './domain/request/${feature}-list.schema.js'
export * from './domain/vo/${feature}.vo.js'
export * from './domain/vo/${feature}-page.vo.js'
export * from './endpoint/register-${feature}-endpoints.js'
export * from './mapper/${feature}.mapper.js'
export * from './service/${feature}.service.js'
export * from './${feature}.constants.js'
`
  }
}

function clientTemplates(input: ExtensionTemplateInput): Record<string, string> {
  const { id, feature, className } = input
  const base = `src/client/${feature}`
  return {
    'src/client/index.tsx': `/** Pactor module entry: registers the extension's client components and messages. */
import { ${className}Table, ${feature}Messages } from './${feature}'

export const extensions = {
  components: { ${className}Table },
  actions: {},
  messages: ${feature}Messages
}
`,
    [`${base}/index.ts`]: `import './styles.css'

export { ${className}Table } from './components/${feature}-table'
export type { ${className}Page } from './models/${feature}-page'
export type { ${className}Row } from './models/${feature}-row'
export type { ${className}TableProps } from './models/${feature}-table.props'
export { ${feature}Messages } from './${feature}.messages'
`,
    [`${base}/models/${feature}-row.ts`]: `/** Lifecycle state of a ${feature}, mirrored from the endpoint VO. */
export type ${className}Status = 'active' | 'archived'

/** One ${feature} row rendered by the client table. */
export interface ${className}Row {
  ${feature}Id: string
  title: string
  status: ${className}Status
  updatedAt: string
}
`,
    [`${base}/models/${feature}-page.ts`]: `import type { ${className}Row } from './${feature}-row'

/** Paginated ${feature} response consumed by the client table. */
export interface ${className}Page {
  items: ${className}Row[]
  total: number
  page: number
  pageSize: number
}
`,
    [`${base}/models/${feature}-table.props.ts`]: `import type { ${className}Page } from './${feature}-page'

/** Props accepted by the ${feature} table. */
export interface ${className}TableProps {
  records?: ${className}Page
  loading?: boolean
}
`,
    [`${base}/components/${feature}-table.tsx`]: `import React from 'react'
import type { ${className}TableProps } from '../models/${feature}-table.props'

const STATUS_LABELS = {
  active: '进行中',
  archived: '已归档'
} as const

/**
 * ${className} table.
 *
 * Client components receive the endpoint VO as props and keep their model types
 * local, so the browser bundle never imports server code.
 */
export function ${className}Table({ records, loading = false }: ${className}TableProps) {
  const rows = records?.items ?? []

  if (loading) return <div className="${feature}-state">正在加载…</div>
  if (rows.length === 0) return <div className="${feature}-state">暂无数据</div>

  return (
    <table className="${feature}-table">
      <thead>
        <tr>
          <th>ID</th>
          <th>标题</th>
          <th>状态</th>
          <th>更新时间</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.${feature}Id}>
            <td>{row.${feature}Id}</td>
            <td>{row.title}</td>
            <td>{STATUS_LABELS[row.status]}</td>
            <td>{row.updatedAt.slice(0, 10)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
`,
    [`${base}/${feature}.messages.ts`]: `/** Module i18n table. Page titles remain literals until the host owns locale keys. */
export const ${feature}Messages = {
  'zh-CN': {
    '${id}.page.${feature}s': '${className}'
  },
  'en-US': {
    '${id}.page.${feature}s': '${className}'
  }
}
`,
    [`${base}/styles.css`]: `.${feature}-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
}

.${feature}-table th,
.${feature}-table td {
  padding: 0.5rem;
  border-bottom: 1px solid var(--border, #e5e7eb);
  text-align: left;
}

.${feature}-state {
  padding: 2rem;
  color: var(--muted-foreground, #64748b);
  text-align: center;
}
`
  }
}

function pagesTemplates(input: ExtensionTemplateInput, mode: 'fullstack' | 'ui'): Record<string, string> {
  const { feature, className, resource, apiPath } = input
  const page = mode === 'fullstack'
    ? `dsl: '1.0'
page:
  id: ${feature}s
  title: ${className}
access:
  type: resource
  resource: '${resource}'

state:
  pageNo: 1
  pageSize: 20

dataSources:
  ${feature}s:
    type: http
    autoLoad: true
    request:
      method: GET
      url: '${apiPath}'
      params:
        page: \${state.pageNo}
        pageSize: \${state.pageSize}

body:
  type: Page
  children:
    - type: PageHeader
      props:
        title: ${className}
        description: 页面、客户端组件和后端接口属于同一个扩展特性。
    - type: Card
      children:
        - type: ${className}Table
          props:
            records: \${data.${feature}s}
            loading: \${dataStatus.${feature}s.loading}
        - type: Pagination
          props:
            total: \${data.${feature}s.total}
            page: \${state.pageNo}
            pageSize: \${state.pageSize}
            pageSizeOptions: [10, 20, 50]
            align: right
            className: mt-3
          events:
            onChange:
              - action: setState
                params:
                  pageNo: \${event}
              - action: reload
                params:
                  dataSource: ${feature}s
            onPageSizeChange:
              - action: setState
                params:
                  pageNo: 1
                  pageSize: \${event}
              - action: reload
                params:
                  dataSource: ${feature}s
`
    : `dsl: '1.0'
page:
  id: ${feature}s
  title: ${className}

body:
  type: Page
  children:
    - type: PageHeader
      props:
        title: ${className}
        description: 这个页面演示扩展内的自定义客户端组件；数据由页面直接提供。
    - type: Card
      children:
        - type: ${className}Table
          props:
            records:
              items:
                - ${feature}Id: '${input.short}-1001'
                  title: '${className} example'
                  status: active
                  updatedAt: '2026-01-01'
              total: 1
              page: 1
              pageSize: 20
`
  return {
    [`src/pages/${feature}s.page.yaml`]: page,
    'src/pages/sitemap.yaml': `pages:
  - id: ${feature}s
    path: /${feature}s
    title: ${className}
`
  }
}

export function extensionFiles(
  input: ExtensionTemplateInput,
  type: 'backend' | 'ui' | 'fullstack'
): Record<string, string> {
  const files: Record<string, string> = {}
  if (type !== 'ui') {
    files['src/server/contributions.ts'] = contributionsTemplate(input)
    files['src/server/component.ts'] = serverTemplate(input)
    files['src/server/shared/request-authorization.ts'] = requestAuthorizationTemplate()
    Object.assign(files, featureTemplates(input))
    files['resources/i18n/zh-CN.json'] = `${JSON.stringify({ [`${input.id}.record.list`]: '记录列表' }, null, 2)}\n`
    files['resources/i18n/en-US.json'] = `${JSON.stringify({ [`${input.id}.record.list`]: 'List records' }, null, 2)}\n`
  }
  if (type !== 'backend') {
    Object.assign(files, clientTemplates(input))
    Object.assign(files, pagesTemplates(input, type === 'fullstack' ? 'fullstack' : 'ui'))
  }
  return files
}

export function tsconfigServer(): string {
  return `${JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      declaration: true,
      outDir: 'dist/server',
      rootDir: 'src/server',
      skipLibCheck: true,
      types: ['node']
    },
    include: ['src/server/**/*.ts']
  }, null, 2)}\n`
}

export function tsconfigClient(): string {
  return `${JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['react', 'react-dom']
    },
    include: ['src/client/**/*.ts', 'src/client/**/*.tsx']
  }, null, 2)}\n`
}

export function tsconfigTest(): string {
  return `${JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['node', 'vitest']
    },
    include: ['test/**/*.ts', 'src/server/**/*.ts', 'src/client/**/*.ts', 'src/client/**/*.tsx']
  }, null, 2)}\n`
}

export function testTemplate(input: ExtensionTemplateInput, type: 'backend' | 'ui' | 'fullstack'): string {
  const { id, feature, className } = input
  if (type === 'ui') {
    return `import { describe, expect, it } from 'vitest'

describe('${id}', () => {
  it('is configured', () => {
    expect(true).toBe(true)
  })
})
`
  }
  return `import { describe, expect, it } from 'vitest'
import { ${className}Service } from '../src/server/${feature}/service/${feature}.service.js'

describe('${className}Service', () => {
  it('returns a page of ${feature}s', () => {
    const page = new ${className}Service().list({ page: 1, pageSize: 20 })
    expect(page.total).toBeGreaterThan(0)
    expect(page.items.length).toBeGreaterThan(0)
  })
})
`
}
