import { adminContributionSource, createAdminComponents } from '@comlino/admin'
import { adminRealmEntities } from '@comlino/admin'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { bootstrapAdmin } from '../packages/admin/src/bootstrap.js'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities } from '@comlino/console'
import { webComponent } from '@comlino/web'

/**
 * Page ↔ API contract, checked with a real identity.
 *
 * The route-table test proves every URL a page names exists. It cannot prove the
 * endpoint is callable by that page's audience, nor that the response shape matches
 * how the page consumes it (`${data.x}` for a list, `${data.x.items}` for a page).
 * This boots the Admin realm with the real UI packages, fetches each page the
 * sitemap offers, then calls every declared data source as that same user.
 */

const KEY = Buffer.alloc(32, 21).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 22).toString('base64')
const repoRoot = fileURLToPath(new URL('..', import.meta.url))

/** A minimal admin realm whose resource root loads the shipped UI packages. */
async function resourceRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-page-api-'))
  await mkdir(join(root, 'pages'), { recursive: true })
  await mkdir(join(root, 'layouts'), { recursive: true })
  await writeFile(join(root, 'layouts', 'admin.yaml'), 'dsl: "1.0"\nbody:\n  type: PageOutlet\n')
  await writeFile(
    join(root, 'pages', 'home.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.home
body:
  type: Page
`
  )
  // Every console page the admin shell offers, referenced by the menu so the
  // router can reach it (Pactor routes are menu-driven).
  await writeFile(
    join(root, 'sitemap.yaml'),
    `pages:
  - id: admin.home
    path: /
menus:
  - id: home
    type: page
    pageId: admin.home
    title: 管理台
    order: 1
  - id: iam
    type: page
    pageId: comlino.console.iam
    title: 角色与权限
    order: 10
  - id: tenants
    type: page
    pageId: comlino.console.tenants
    title: 租户
    order: 11
  - id: dictionaries
    type: page
    pageId: comlino.console.dictionaries
    title: 数据字典
    order: 12
  - id: settings
    type: page
    pageId: comlino.console.settings
    title: 系统设置
    order: 13
  - id: audit
    type: page
    pageId: comlino.console.audit
    title: 操作审计
    order: 14
`
  )
  return root
}

async function bootstrapRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-page-api-boot-'))
  await mkdir(join(root, 'config', 'bootstrap'), { recursive: true })
  await writeFile(
    join(root, 'config', 'bootstrap', 'roles.yaml'),
    `roles:
  - roleCode: sys_admin
    roleName: 系统管理员
    administrator: true
    system: true
`
  )
  await writeFile(
    join(root, 'config', 'bootstrap', 'users.yaml'),
    `enabled: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
`
  )
  return root
}

function config(root: string): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'page-api', name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'zh-CN', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    web: {
      enabled: true,
      mode: 'development',
      resourceRoot: root,
      publicRoot: root,
      hmr: false,
      modules: [],
      defaultLayout: 'admin',
      loginPath: '/login'
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  }
  return new ConfigService(value, process.cwd())
}

async function startRealm() {
  const root = await resourceRoot()
  const app = new ComlinoApplication({
    applicationId: 'page-api',
    realm: 'admin',
    target: 'admin',
    config: config(root),
    sources: [adminContributionSource()],
    components: [
      ...createAdminComponents({
        applicationId: 'page-api',
        capabilities: { workspace: false, project: false }
      }),
      apiComponent(),
      webComponent({ root }),
      httpComponent({
        listen: false,
        after: ['adminEndpoints','web', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
        authorizationService: 'iam',
        authService: 'identity',
        auditService: 'audit'
      })
    ],
    core: {
      security: { staticKey: { keyId: 'test', version: 1, key: KEY }, authKeyRef: 'AUTH_KEY', env: { AUTH_KEY } },
      database: {
        memory: true,
        createSchema: true,
        entities: consoleEntities('admin', adminRealmEntities, { workspace: false, project: false })
      }
    }
  })
  await app.start()
  await bootstrapAdmin(app.ctx, { root: await bootstrapRoot(), logger: { info: () => undefined, warn: () => undefined } })
  return { app, server: app.ctx.get('http') as HttpServer }
}

interface DataSource {
  name: string
  url: string
}

/** Data sources a page declares, plus how the page consumes each one. */
function readDataSources(schema: Record<string, unknown>): DataSource[] {
  const sources = schema.dataSources
  if (!sources || typeof sources !== 'object') return []
  const result: DataSource[] = []
  for (const [name, value] of Object.entries(sources as Record<string, unknown>)) {
    const request = (value as { request?: { url?: unknown } } | undefined)?.request
    if (typeof request?.url === 'string') result.push({ name, url: request.url })
  }
  return result
}

/**
 * How the page consumes a data source.
 *
 * Three shapes exist, and the check must not confuse them:
 * - `list`: an array rendered by a Table (or iterated);
 * - `page`: `{ items, total, page, pageSize }` paginated through `${data.x.items}`;
 * - `record`: a single object read field by field (`${data.me.username}`), which is
 *   what every self-service endpoint returns.
 */
type SourceShape = 'list' | 'page' | 'record'

function consumedShape(schema: Record<string, unknown>, name: string): SourceShape | undefined {
  const text = JSON.stringify(schema)
  if (text.includes(`\${data.${name}.items}`)) return 'page'
  // `${data.<name>.<field>}` means one object whose fields the page reads.
  if (new RegExp(`\\$\\{data\\.${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.[A-Za-z_]`).test(text)) {
    return 'record'
  }
  if (text.includes(`\${data.${name}}`)) return 'list'
  return undefined
}

describe('every admin-realm page works for its audience', () => {
  it('serves each menu page and every data source it declares', async () => {
    const { app, server } = await startRealm()
    try {
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'admin', password: 'Admin12345' }
      })
      expect(login.statusCode).toBe(200)
      const headers = { authorization: `Bearer ${login.json().data.token as string}` }

      const sitemap = (await server.inject({ method: 'GET', url: '/api/sitemap', headers })).json()
      const pageIds = (
        sitemap.menus as Array<{ pageId?: string; children?: Array<{ pageId?: string }> }>
      ).flatMap((menu) => [menu.pageId, ...(menu.children ?? []).map((child) => child.pageId)])
        .filter((id): id is string => typeof id === 'string')
      expect(pageIds.length).toBeGreaterThan(3)

      const failures: string[] = []
      let checkedSources = 0

      for (const pageId of pageIds) {
        const page = await server.inject({ method: 'GET', url: `/api/pages/${pageId}`, headers })
        if (page.statusCode !== 200) {
          failures.push(`${pageId}: page ${page.statusCode}`)
          continue
        }
        const schema = page.json().schema as Record<string, unknown>

        for (const source of readDataSources(schema)) {
          checkedSources++
          const response = await server.inject({ method: 'GET', url: source.url, headers })
          if (response.statusCode !== 200) {
            failures.push(`${pageId} ${source.url}: ${response.statusCode}`)
            continue
          }
          // The client adapter unwraps Comlino's `{ success, code, data }`
          // envelope before the DSL sees it, so the shape check must look at
          // `data`, not the transport body.
          const envelope = response.json() as { success?: unknown; data?: unknown }
          const body = envelope.success === true ? envelope.data : envelope
          // The response must match how the page actually reads it.
          const shape = consumedShape(schema, source.name)
          const isArray = Array.isArray(body)
          const isObject = !isArray && body !== null && typeof body === 'object'
          const isPage = isObject && 'items' in body
          if (shape === 'page' && !isPage) {
            failures.push(`${pageId} ${source.url}: page expects .items but response is not a page`)
          } else if (shape === 'record' && (!isObject || isPage)) {
            failures.push(`${pageId} ${source.url}: page reads fields but response is not a single object`)
          } else if (shape !== 'page' && shape !== 'record' && !isArray && !isPage) {
            failures.push(`${pageId} ${source.url}: response is neither a list nor a page`)
          }
        }
      }

      expect(failures).toEqual([])
      // Guards against a vacuous pass if the page inventory changes shape.
      expect(checkedSources).toBeGreaterThan(3)
    } finally {
      await app.stop()
    }
  })
})
