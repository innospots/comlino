import { adminContributionSource, createAdminComponents } from '@comlino/admin'
import { adminRealmEntities } from '@comlino/admin'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bootstrapAdmin } from '../src/bootstrap.js'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type ApiRegistry, type HttpServer } from '@comlino/service'
import { consoleEntities, type IamService, type TenantService } from '@comlino/console'
import { webComponent } from '@comlino/web'

const KEY = Buffer.alloc(32, 7).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 8).toString('base64')

/**
 * Admin realm fixture: one public login page, one authenticated home page, and
 * one page whose buttons need different resources. Pages live in a temp root so
 * the test owns the exact DSL it asserts on.
 */
async function resourceRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-admin-realm-'))
  await mkdir(join(root, 'pages'), { recursive: true })
  await mkdir(join(root, 'layouts'), { recursive: true })
  await writeFile(join(root, 'layouts', 'admin.yaml'), 'dsl: "1.0"\nbody:\n  type: PageOutlet\n')
  await writeFile(
    join(root, 'pages', 'login.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.login
access:
  type: public
body:
  type: Page
  children:
    - type: Text
      props:
        text: sign in
`
  )
  await writeFile(
    join(root, 'pages', 'home.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.home
body:
  type: Page
  children:
    - type: Text
      props:
        text: home
`
  )
  await writeFile(
    join(root, 'pages', 'roles.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.roles
access:
  type: resource
  resource: iam.role:list
body:
  type: Page
  children:
    - type: Button
      access:
        requests:
          - { method: POST, url: /api/iam/roles }
      props:
        text: 新建角色
    - type: Button
      props:
        text: 刷新
    - type: Table
      access:
        fields: [code, name, tenantId]
      props:
        columns:
          - title: 编码
            dataIndex: code
          - title: 名称
            dataIndex: name
          - title: 租户
            dataIndex: tenantId
`
  )
  await writeFile(
    join(root, 'sitemap.yaml'),
    `pages:
  - id: admin.login
    path: /login
  - id: admin.home
    path: /
  - id: admin.roles
    path: /roles
    resource: iam.role:list
menus:
  - id: login
    type: page
    pageId: admin.login
    title: 登录
    layout: admin
    hidden: true
  - id: home
    type: page
    pageId: admin.home
    title: 管理台
    layout: admin
    order: 1
  - id: iam
    type: group
    title: 平台管理
    order: 2
    children:
      - id: iam-roles
        type: page
        pageId: admin.roles
        title: 角色与权限
  - { id: error-404, type: page, pageId: comlino.error.404, title: 页面不存在, hidden: true }
  - { id: error-forbidden, type: page, pageId: comlino.error.forbidden, title: 无权访问, hidden: true }
  - { id: error-internal, type: page, pageId: comlino.error.internal, title: 系统错误, hidden: true }
`
  )
  return root
}

async function bootstrapRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-admin-bootstrap-'))
  await mkdir(join(root, 'config', 'bootstrap'), { recursive: true })
  await writeFile(
    join(root, 'config', 'bootstrap', 'roles.yaml'),
    `roles:
  - roleCode: sys_admin
    roleName: 系统管理员
    administrator: true
    system: true
    sortOrder: 10
  - roleCode: operator
    roleName: 系统运营
    system: true
    sortOrder: 20
    resources:
      - iam.role:list
      - iam.role:read
      - operations.tenant:list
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
  - loginName: opt01
    password: Opt12345
    roleCodes: [operator]
    requirePasswordChange: false
`
  )
  return root
}

function config(root: string): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'admin-realm-test', name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'zh-CN', timezone: 'UTC' },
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

async function startRealm(scopePolicy?: { allows: () => boolean }, tenantProfile = false, workspace = false) {
  const root = await resourceRoot()
  const app = new ComlinoApplication({
    applicationId: 'admin-realm-test',
    realm: 'admin',
    target: 'admin',
    config: config(root),
    sources: [adminContributionSource({ tenantProfile, workspace, project: false })],
    components: [
      ...createAdminComponents({
        applicationId: 'admin-realm-test',
        capabilities: { workspace, project: false, tenantProfile },
        ...(scopePolicy ? { scopePolicy } : {})
      }),
      apiComponent(),
      webComponent({ root, ...(scopePolicy ? { scopePolicy } : {}) }),
      httpComponent({
        listen: false,
        ...(scopePolicy ? { scopePolicy } : {}),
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
        entities: consoleEntities('admin', adminRealmEntities, { workspace, project: false, tenantProfile })
      }
    }
  })
  await app.start()
  const bootRoot = await bootstrapRoot()
  await bootstrapAdmin(app.ctx, { root: bootRoot, logger: { info: () => undefined, warn: () => undefined } })
  return { app, server: app.ctx.get('http') as HttpServer }
}

async function login(server: HttpServer, username: string, password: string): Promise<string> {
  const response = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password }
  })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

describe('admin realm authorization', () => {
  it('manages tenant records without membership and does not expose tenant workspace routes', async () => {
    const { app, server } = await startRealm(undefined, false, true)
    try {
      const tenants = app.ctx.get('tenants') as TenantService
      const tenant = await tenants.create({ name: 'Customer workspace', code: 'workspace-customer', ownerUserId: 'portal-owner' })
      const token = await login(server, 'admin', 'Admin12345')
      const tenantResponse = await server.inject({
        method: 'GET',
        url: `/api/tenants/${tenant.id}`,
        headers: { authorization: `Bearer ${token}` }
      })
      expect(tenantResponse.statusCode).toBe(200)
      const response = await server.inject({
        method: 'GET',
        url: '/api/workspaces',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenant.id }
      })
      expect(response.statusCode).toBe(404)
    } finally {
      await app.stop()
    }
  })
  it('shows tenant profile actions only when the capability and permission are available', async () => {
    const { app, server } = await startRealm(undefined, true)
    try {
      const tenants = app.ctx.get('tenants') as TenantService
      const tenant = await tenants.create({ name: 'Profile test', code: 'profile-test', ownerUserId: 'profile-owner' })
      const admin = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${admin}` }
      const page = await server.inject({ method: 'GET', url: '/api/pages/comlino.console.tenants', headers })
      expect(JSON.stringify(page.json().schema.body)).toContain('租户资料')
      const read = await server.inject({ method: 'GET', url: `/api/tenants/${tenant.id}/profile`, headers })
      expect(read.statusCode).toBe(204)
      const write = await server.inject({ method: 'PUT', url: `/api/tenants/${tenant.id}/profile`, headers, payload: { displayName: 'Updated profile' } })
      expect(write.statusCode).toBe(200)
      const saved = await server.inject({ method: 'GET', url: `/api/tenants/${tenant.id}/profile`, headers })
      expect(saved.json().data).toMatchObject({ displayName: 'Updated profile' })
      const iam = app.ctx.get('iam') as IamService
      const operatorRole = (await iam.listRoles()).find(({ code }) => code === 'operator')!
      await iam.setGrants(operatorRole.id, [{ resourceKey: 'admin.tenant.tenant:list' }])
      const operator = await login(server, 'opt01', 'Opt12345')
      const limited = await server.inject({ method: 'GET', url: '/api/pages/comlino.console.tenants', headers: { authorization: `Bearer ${operator}` } })
      expect(limited.statusCode).toBe(200)
      expect(JSON.stringify(limited.json().schema.body)).not.toContain('租户资料')
      await iam.setGrants(operatorRole.id, [{ resourceKey: 'admin.tenant.tenant:list' }, { resourceKey: 'admin.tenant.profile:read' }])
      const readOnly = await server.inject({ method: 'GET', url: '/api/pages/comlino.console.tenants', headers: { authorization: `Bearer ${operator}` } })
      expect(JSON.stringify(readOnly.json().schema.body)).toContain('租户资料')
      expect(JSON.stringify(readOnly.json().schema.body)).not.toContain('租户资料已保存')
    } finally {
      await app.stop()
    }
  })
  it('allows authorized audit export as a CSV attachment', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const response = await server.inject({ method: 'GET', url: '/api/audit/operations/export', headers: { authorization: `Bearer ${token}` } })
      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toMatch(/^text\/csv/)
      expect(response.headers['content-disposition']).toBe('attachment; filename="operation-audit.csv"')
      expect(response.body).toContain('time,actor,action,resource,target,code,success')
      const operator = await login(server, 'opt01', 'Opt12345')
      const denied = await server.inject({ method: 'GET', url: '/api/audit/operations/export', headers: { authorization: `Bearer ${operator}` } })
      expect(denied.statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })
  it('offers ID-based role binding when the operator cannot list users', async () => {
    const { app, server } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as IamService
      const role = (await iam.listRoles()).find(({ code }) => code === 'operator')!
      await iam.setGrants(role.id, [
        { resourceKey: 'admin.iam.binding:list' },
        { resourceKey: 'admin.iam.binding:create' },
        { resourceKey: 'admin.iam.role:read' }
      ])
      const token = await login(server, 'opt01', 'Opt12345')
      const headers = { authorization: `Bearer ${token}` }
      const page = await server.inject({ method: 'GET', url: '/api/pages/comlino.console.admin-bindings', headers })
      expect(page.statusCode).toBe(200)
      expect(page.json().schema.dataSources.users).toBeUndefined()
      expect(JSON.stringify(page.json().schema.body)).toContain('主体 ID')
      expect((await server.inject({ method: 'GET', url: '/api/iam/users', headers })).statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })
  it('rejects key-only grant replacement when a role has advanced restrictions', async () => {
    const { app, server } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as IamService
      const role = await iam.createRole({ code: 'advanced-restrictions', name: 'Advanced restrictions' })
      await iam.setGrants(role.id, [
        { resourceKey: 'admin.iam.role:list', fieldPolicy: { name: 'mask' } },
        { resourceKey: 'admin.iam.role:create', effect: 'DENY' }
      ])
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }
      const update = await server.inject({ method: 'PUT', url: `/api/iam/roles/${role.id}/grants/keys`, headers, payload: { resourceKeys: ['admin.iam.role:list'] } })
      expect(update.statusCode).toBe(409)
      const grants = await iam.listGrants(role.id)
      expect(grants).toContainEqual(expect.objectContaining({ resourceKey: 'admin.iam.role:create', effect: 'DENY' }))
      const fullRead = await server.inject({ method: 'GET', url: `/api/iam/roles/${role.id}/grants`, headers })
      expect(fullRead.statusCode).toBe(200)
      expect(fullRead.json().data).toContainEqual(expect.objectContaining({ resourceKey: 'admin.iam.role:list', fieldPolicy: { name: 'mask' } }))
      const db = app.ctx.get('database') as import('@comlino/core/database').DatabaseService
      const grantRows = db.boundaryRepository(adminRealmEntities.iam.grant, { applicationId: 'admin-realm-test' })
      const restricted = await grantRows.findOne({ roleId: role.id, resourceKey: 'admin.iam.role:list' })
      expect(restricted?.fieldPolicy).toEqual({ name: 'mask' })
      await grantRows.nativeUpdate({ roleId: role.id, resourceKey: 'admin.iam.role:list' }, { fieldPolicyId: 'legacy-policy' })
      const replace = await server.inject({ method: 'PUT', url: `/api/iam/roles/${role.id}/grants`, headers, payload: { grants: [{ resourceKey: 'admin.iam.role:list', fieldPolicy: { name: 'mask' } }] } })
      expect(replace.statusCode).toBe(409)
      expect((await iam.listGrants(role.id)).find((grant) => grant.resourceKey === 'admin.iam.role:list')?.fieldPolicyId).toBe('legacy-policy')
    } finally {
      await app.stop()
    }
  })
  it('saves the signed-in administrator preference at system scope', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }
      const update = await server.inject({ method: 'PUT', url: '/api/profile/preferences/console.locale.default', headers, payload: { value: 'en-US' } })
      expect(update.statusCode).toBe(200)
      const list = await server.inject({ method: 'GET', url: '/api/profile/preferences', headers })
      expect(list.statusCode).toBe(200)
      expect(list.json().data).toContainEqual(expect.objectContaining({ key: 'console.locale.default', value: 'en-US', source: 'user' }))
    } finally {
      await app.stop()
    }
  })
  it('applies custom scope restrictions to both page resources and APIs', async () => {
    const { app, server } = await startRealm({ allows: () => false })
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }
      const sitemap = (await server.inject({ method: 'GET', url: '/api/sitemap', headers })).json()
      expect(sitemap.pages.map((page: { id: string }) => page.id)).not.toContain('admin.roles')
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.roles', headers })).statusCode).toBe(403)
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers })).statusCode).toBe(403)
      const profile = await server.inject({ method: 'GET', url: '/api/auth/me', headers })
      expect(profile.statusCode).toBe(200)
      expect(profile.json().data.permissions).toEqual([])
    } finally {
      await app.stop()
    }
  })
  it('sends anonymous callers to the login page and hides every private menu', async () => {
    const { app, server } = await startRealm()
    try {
      const sitemap = await server.inject({ method: 'GET', url: '/api/sitemap' })
      expect(sitemap.statusCode).toBe(200)
      const body = sitemap.json()
      expect(body.user).toBeUndefined()
      // Public pages survive: the login page plus the shared error pages the
      // console module contributes, so a signed-out visitor still gets a readable
      // 404/403/500 inside the shell. Every private page is filtered out.
      const anonymousPages = body.pages.map((page: { id: string }) => page.id)
      expect(anonymousPages).toEqual(
        expect.arrayContaining(['admin.login', 'comlino.error.404', 'comlino.error.forbidden'])
      )
      expect(anonymousPages).not.toContain('admin.home')
      expect(anonymousPages).not.toContain('comlino.console.iam')
      expect(body.auth.loginPath).toBe('/login')
      const login = body.menus.find((menu: { id: string }) => menu.id === 'login')
      // The menu declares no path of its own; the client merges the page path.
      expect(login).toMatchObject({ public: true, pageId: 'admin.login' })
      // The IAM group would be empty, so the whole group is removed.
      expect(body.menus.map((menu: { id: string }) => menu.id)).not.toContain('iam')

      // Direct navigation must fail the same way, not just the menu.
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.home' })).statusCode).toBe(401)
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.roles' })).statusCode).toBe(401)
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.login' })).statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('gives the administrator every page and button', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }

      const sitemap = (await server.inject({ method: 'GET', url: '/api/sitemap', headers })).json()
      // The administrator role grants every Admin resource, so the framework
      // console pages contributed by `@comlino/ui-admin` are all visible too.
      expect(sitemap.pages.map((page: { id: string }) => page.id)).toEqual(
        expect.arrayContaining([
          'admin.home',
          'admin.login',
          'admin.roles',
          'comlino.console.iam',
          'comlino.console.tenants',
          'comlino.console.audit',
          'comlino.console.dictionaries',
          'comlino.console.settings'
        ])
      )
      // Navigation belongs to the application shell. The framework UI package
      // ships pages, not menus, so only the fixture's own entries appear here.
      const menuIds = sitemap.menus.map((menu: { id: string }) => menu.id)
      expect(menuIds.slice(0, 3)).toEqual(['login', 'home', 'iam'])
      expect(menuIds).not.toContain('console')
      // Error pages are reachable routes but must stay out of the sidebar; the
      // login entry is hidden for the same reason (the client redirects to it
      // rather than listing it).
      const hidden = sitemap.menus
        .filter((menu: { hidden?: boolean }) => menu.hidden === true)
        .map((menu: { id: string }) => menu.id)
      expect(hidden.sort()).toEqual(['error-404', 'error-forbidden', 'error-internal', 'login'])
      // No duplicates: the module entry for a page the app already declared is
      // dropped rather than rendered twice.
      expect(new Set(menuIds).size).toBe(menuIds.length)
      expect(sitemap.permissions).toContain('iam.role:create')

      const page = await server.inject({ method: 'GET', url: '/api/pages/admin.roles', headers })
      expect(page.statusCode).toBe(200)
      const children = page.json().schema.body.children as Array<Record<string, unknown>>
      const texts = children
        .filter((node) => node.type === 'Button')
        .map((node) => (node.props as { text: string }).text)
      expect(texts).toEqual(['新建角色', '刷新'])

      // The operator resource works at system scope: the admin list route reads
      // every tenant rather than the caller's memberships.
      const tenants = await server.inject({ method: 'GET', url: '/api/tenants', headers })
      expect(tenants.statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('keeps a limited operator out of ungranted pages and buttons', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'opt01', 'Opt12345')
      const headers = { authorization: `Bearer ${token}` }

      const sitemap = (await server.inject({ method: 'GET', url: '/api/sitemap', headers })).json()
      // The operator holds iam.role:list, so the page and its menu are visible.
      // `comlino.console.iam` declares the same resource, so it appears too.
      expect(sitemap.pages.map((page: { id: string }) => page.id)).toEqual(
        expect.arrayContaining(['admin.home', 'admin.login', 'admin.roles', 'comlino.console.iam'])
      )
      // Pages needing resources the operator does not hold stay hidden.
      expect(sitemap.pages.map((page: { id: string }) => page.id)).not.toContain('comlino.console.settings')
      expect(sitemap.permissions).not.toContain('iam.role:create')

      // The shipped role page filters mutation controls for a list-only operator.
      const rolesPage = await server.inject({ method: 'GET', url: '/api/pages/comlino.console.iam', headers })
      expect(rolesPage.statusCode).toBe(200)
      expect(JSON.stringify(rolesPage.json().schema.body)).not.toContain('编辑')
      expect(JSON.stringify(rolesPage.json().schema.body)).not.toContain('删除')

      const page = await server.inject({ method: 'GET', url: '/api/pages/admin.roles', headers })
      expect(page.statusCode).toBe(200)
      const children = page.json().schema.body.children as Array<Record<string, unknown>>
      const texts = children
        .filter((node) => node.type === 'Button')
        .map((node) => (node.props as { text: string }).text)
      // The create button is gated by the POST route resource, not by the page.
      expect(texts).toEqual(['刷新'])

      // Hiding the button is UX; the endpoint still refuses the call.
      const create = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers,
        payload: { code: 'auditor', name: 'Auditor' }
      })
      expect(create.statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })

  it('reads a role and filters the role list', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }
      const list = await server.inject({ method: 'GET', url: '/api/iam/roles?input=operator&status=ACTIVE', headers })
      expect(list.statusCode).toBe(200)
      const roles = list.json().data as Array<{ id: string; code: string; name: string }>
      expect(roles).toEqual([expect.objectContaining({ code: 'operator' })])
      const detail = await server.inject({ method: 'GET', url: `/api/iam/roles/${roles[0]!.id}`, headers })
      expect(detail.statusCode).toBe(200)
      expect(detail.json().data).toMatchObject({ code: 'operator', status: 'ACTIVE', system: true })

      const catalog = await server.inject({ method: 'GET', url: '/api/iam/resources/catalog', headers })
      expect(catalog.statusCode).toBe(200)
      const flatten = (nodes: Array<Record<string, any>>): Array<Record<string, any>> =>
        nodes.flatMap((node) => [node, ...flatten((node.children as Array<Record<string, any>> | undefined) ?? [])])
      const nodes = flatten(catalog.json().data as Array<Record<string, any>>)
      const roleModule = nodes.find((node) => String(node.resourceKey).endsWith(':admin.iam:role'))
      expect(roleModule?.grants?.viewGroups?.[0]?.items).toEqual(
        expect.arrayContaining([expect.objectContaining({ resourceKey: 'admin.iam.role:list' })])
      )
      expect(roleModule?.grants?.operationGroups?.[0]?.items).toEqual(
        expect.arrayContaining([expect.objectContaining({ resourceKey: 'admin.iam.role:create' })])
      )
    } finally {
      await app.stop()
    }
  })

  it('requires role read access to show or open the role detail page', async () => {
    const { app, server } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as IamService
      const role = (await iam.listRoles()).find(({ code }) => code === 'operator')!
      await iam.setGrants(role.id, [{ resourceKey: 'admin.iam.role:list' }])
      const token = await login(server, 'opt01', 'Opt12345')
      const headers = { authorization: `Bearer ${token}` }
      const get = (url: string) => server.inject({ method: 'GET', url, headers })
      const grantsPage = '/api/pages/comlino.console.iam-detail'
      const sitemap = (await get('/api/sitemap')).json()
      expect(sitemap.pages).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'comlino.console.iam' })]))
      expect(sitemap.pages).not.toContainEqual(expect.objectContaining({ id: 'comlino.console.iam-detail' }))
      expect((await get(grantsPage)).statusCode).toBe(403)
      expect((await get('/api/iam/roles/options')).statusCode).toBe(403)

      await iam.setGrants(role.id, [{ resourceKey: 'admin.iam.role:read' }])
      expect((await get(grantsPage)).statusCode).toBe(200)
      expect((await get('/api/iam/roles/options')).statusCode).toBe(200)
      expect((await get('/api/sitemap')).json().pages).toContainEqual(
        expect.objectContaining({ id: 'comlino.console.iam-detail' })
      )
    } finally {
      await app.stop()
    }
  })

  it('denies a page the operator cannot open even if the menu is guessed', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'opt01', 'Opt12345')
      const headers = { authorization: `Bearer ${token}` }
      // `comlino.console.settings` is not part of this fixture, but an unknown id
      // must be 404 rather than leaking existence.
      expect((await server.inject({ method: 'GET', url: '/api/pages/missing.page', headers })).statusCode).toBe(404)
      // The home page needs a session only, which the operator has.
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.home', headers })).statusCode).toBe(200)
    } finally {
      await app.stop()
    }
  })

  it('turns a role grant into access without a restart', async () => {
    // The whole chain under test: user -> role binding -> role grant -> resource
    // -> page/menu/button. A grant written through the API must take effect for
    // the next request of the bound user, with no restart and no cache flush.
    const { app, server } = await startRealm()
    try {
      const adminToken = await login(server, 'admin', 'Admin12345')
      const adminHeaders = { authorization: `Bearer ${adminToken}` }

      // A role that may read roles but not create them.
      const created = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers: adminHeaders,
        payload: { code: 'reviewer', name: 'Reviewer' }
      })
      expect(created.statusCode).toBe(201)
      const roleId = created.json().data.id as string

      const granted = await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers: adminHeaders,
        payload: { resourceKeys: ['iam.role:list'] }
      })
      expect(granted.statusCode).toBe(200)

      const keys = await server.inject({
        method: 'GET',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers: adminHeaders
      })
      expect(keys.json().data).toEqual(['admin.iam.role:list'])

      // Bind the operator (who already has iam.role:list via `operator`) to a
      // *second* role that only adds nothing: proves the binding path works and
      // that permissions are the union of all bound roles.
      const operatorUser = await findUserId(app, 'opt01')
      const binding = await server.inject({
        method: 'POST',
        url: '/api/iam/bindings',
        headers: adminHeaders,
        payload: { roleId, subjectType: 'user', subjectId: operatorUser, scope: { type: 'system' } }
      })
      expect(binding.statusCode).toBe(201)

      const operatorToken = await login(server, 'opt01', 'Opt12345')
      const operatorHeaders = { authorization: `Bearer ${operatorToken}` }
      const before = (await server.inject({ method: 'GET', url: '/api/sitemap', headers: operatorHeaders })).json()
      expect(before.permissions).not.toContain('iam.role:create')

      // Now grant create and confirm both the permission set and the button.
      await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers: adminHeaders,
        payload: { resourceKeys: ['iam.role:list', 'iam.role:create'] }
      })
      const after = (await server.inject({ method: 'GET', url: '/api/sitemap', headers: operatorHeaders })).json()
      expect(after.permissions).toContain('iam.role:create')

      const page = await server.inject({ method: 'GET', url: '/api/pages/admin.roles', headers: operatorHeaders })
      const texts = (page.json().schema.body.children as Array<Record<string, unknown>>)
        .filter((node) => node.type === 'Button')
        .map((node) => (node.props as { text: string }).text)
      expect(texts).toEqual(['新建角色', '刷新'])

      // Revoking removes it again, and the endpoint refuses in the same breath.
      await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers: adminHeaders,
        payload: { resourceKeys: ['iam.role:list'] }
      })
      const revoked = (await server.inject({ method: 'GET', url: '/api/sitemap', headers: operatorHeaders })).json()
      expect(revoked.permissions).not.toContain('iam.role:create')
      expect(
        (
          await server.inject({
            method: 'POST',
            url: '/api/iam/roles',
            headers: operatorHeaders,
            payload: { code: 'sneaky', name: 'Sneaky' }
          })
        ).statusCode
      ).toBe(403)
    } finally {
      await app.stop()
    }
  })

  it('refuses to write grants for a resource the caller may not administer', async () => {
    const { app, server } = await startRealm()
    try {
      const operatorToken = await login(server, 'opt01', 'Opt12345')
      const operatorHeaders = { authorization: `Bearer ${operatorToken}` }
      // The operator may read roles but not grant them.
      const response = await server.inject({
        method: 'PUT',
        url: '/api/iam/roles/any-role/grants/keys',
        headers: operatorHeaders,
        payload: { resourceKeys: ['operations.tenant:list'] }
      })
      expect(response.statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })

  it('refuses to remove a deny on a resource the grant editor does not hold', async () => {
    const { app, server } = await startRealm()
    try {
      const admin = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${admin}` }
      const editorRole = (await server.inject({ method: 'POST', url: '/api/iam/roles', headers, payload: { code: 'deny_editor', name: 'Deny editor' } })).json().data.id as string
      await server.inject({ method: 'PUT', url: `/api/iam/roles/${editorRole}/grants/keys`, headers, payload: { resourceKeys: ['iam.role:grant'] } })
      await createAdminUser(app, 'deny-editor', 'DenyEditor123!', editorRole)
      const targetRole = (await server.inject({ method: 'POST', url: '/api/iam/roles', headers, payload: { code: 'deny_target', name: 'Deny target' } })).json().data.id as string
      const set = await server.inject({ method: 'PUT', url: `/api/iam/roles/${targetRole}/grants`, headers, payload: { grants: [{ resourceKey: 'operations.tenant:disable', effect: 'DENY' }] } })
      expect(set.statusCode).toBe(200)
      const editor = await login(server, 'deny-editor', 'DenyEditor123!')
      const response = await server.inject({ method: 'PUT', url: `/api/iam/roles/${targetRole}/grants`, headers: { authorization: `Bearer ${editor}` }, payload: { grants: [] } })
      expect(response.statusCode).toBe(403)
      const grants = await server.inject({ method: 'GET', url: `/api/iam/roles/${targetRole}/grants`, headers })
      expect(grants.json().data).toMatchObject([{ resourceKey: 'operations.tenant:disable', effect: 'DENY' }])
    } finally {
      await app.stop()
    }
  })

  it('rejects malformed field policies instead of storing ineffective restrictions', async () => {
    const { app, server } = await startRealm()
    try {
      const admin = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${admin}` }
      const role = (await server.inject({ method: 'POST', url: '/api/iam/roles', headers, payload: { code: 'invalid_policy', name: 'Invalid policy' } })).json().data.id as string
      const response = await server.inject({ method: 'PUT', url: `/api/iam/roles/${role}/grants`, headers, payload: { grants: [{ resourceKey: 'iam.user:list', fieldPolicy: { email: 'hidden' } }] } })
      expect(response.statusCode).toBe(400)
    } finally {
      await app.stop()
    }
  })

  it('denies a grant whose linked field policy cannot be resolved', async () => {
    const { app, server } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as IamService
      const role = await iam.createRole({ code: 'linked_policy', name: 'Linked policy' })
      await iam.setGrants(role.id, [{ resourceKey: 'admin.iam.user:list' }])
      await createAdminUser(app, 'linked-policy-user', 'LinkedPolicy123!', role.id)
      const db = app.ctx.get('database') as import('@comlino/core/database').DatabaseService
      await db.boundaryRepository(adminRealmEntities.iam.grant, { applicationId: 'admin-realm-test' }).nativeUpdate({ roleId: role.id, resourceKey: 'admin.iam.user:list' }, { fieldPolicyId: 'unresolved' })
      iam.invalidate()
      const token = await login(server, 'linked-policy-user', 'LinkedPolicy123!')
      const headers = { authorization: `Bearer ${token}` }
      const response = await server.inject({ method: 'GET', url: '/api/iam/users', headers })
      expect(response.statusCode).toBe(403)
      const sitemap = await server.inject({ method: 'GET', url: '/api/sitemap', headers })
      expect(sitemap.json().permissions).not.toContain('iam.user:list')
      await db.boundaryRepository(adminRealmEntities.iam.grant, { applicationId: 'admin-realm-test' }).nativeUpdate({ roleId: role.id, resourceKey: 'admin.iam.user:list' }, { fieldPolicyId: null, fieldPolicy: { email: 'invalid' } })
      iam.invalidate()
      expect((await server.inject({ method: 'GET', url: '/api/iam/users', headers })).statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })

  it('prevents delegation and binding that weaken the editor’s field restrictions', async () => {
    const { app, server } = await startRealm()
    try {
      const headers = { authorization: `Bearer ${await login(server, 'admin', 'Admin12345')}` }
      const createRole = async (code: string) => (await server.inject({ method: 'POST', url: '/api/iam/roles', headers, payload: { code, name: code } })).json().data.id as string
      const editorRole = await createRole('field_restricted_editor')
      const resourceKey = 'admin.iam.user:list'
      const grants = [{ resourceKey: 'iam.role:grant' }, { resourceKey: 'iam.binding:create' }, { resourceKey, fieldPolicy: { email: 'omit' } }]
      expect((await server.inject({ method: 'PUT', url: `/api/iam/roles/${editorRole}/grants`, headers, payload: { grants } })).statusCode).toBe(200)
      const userId = await createAdminUser(app, 'field-editor', 'FieldEditor123!', editorRole)
      const unrestricted = await createRole('field_unrestricted')
      expect((await server.inject({ method: 'PUT', url: `/api/iam/roles/${unrestricted}/grants/keys`, headers, payload: { resourceKeys: [resourceKey] } })).statusCode).toBe(200)
      const editorHeaders = { authorization: `Bearer ${await login(server, 'field-editor', 'FieldEditor123!')}` }
      const target = await createRole('field_target')
      const write = await server.inject({ method: 'PUT', url: `/api/iam/roles/${target}/grants/keys`, headers: editorHeaders, payload: { resourceKeys: [resourceKey] } })
      expect(write.statusCode).toBe(403)
      const restrictedWrite = await server.inject({ method: 'PUT', url: `/api/iam/roles/${target}/grants`, headers: editorHeaders, payload: { grants: [{ resourceKey, fieldPolicy: { email: 'omit' } }] } })
      expect(restrictedWrite.statusCode).toBe(200)
      const binding = await server.inject({ method: 'POST', url: '/api/iam/bindings', headers: editorHeaders, payload: { roleId: unrestricted, subjectType: 'user', subjectId: userId, scope: { type: 'system' } } })
      expect(binding.statusCode).toBe(403)
      const restrictedBinding = await server.inject({ method: 'POST', url: '/api/iam/bindings', headers: editorHeaders, payload: { roleId: target, subjectType: 'user', subjectId: userId, scope: { type: 'system' } } })
      expect(restrictedBinding.statusCode).toBe(201)
    } finally {
      await app.stop()
    }
  })

  it('refuses to bind a role with permissions the actor cannot delegate', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'admin', 'Admin12345')
      const headers = { authorization: `Bearer ${token}` }
      const createRole = async (code: string, resourceKeys: string[]) => {
        const created = await server.inject({ method: 'POST', url: '/api/iam/roles', headers, payload: { code, name: code } })
        expect(created.statusCode).toBe(201)
        const id = created.json().data.id as string
        const granted = await server.inject({
          method: 'PUT', url: `/api/iam/roles/${id}/grants/keys`, headers, payload: { resourceKeys }
        })
        expect(granted.statusCode).toBe(200)
        return id
      }
      const binder = await createRole('limited_binder', ['iam.binding:create'])
      const privileged = await createRole('privileged_binding_target', ['operations.tenant:disable'])
      const userId = await createAdminUser(app, 'limited-binder', 'Binder12345', binder)
      const limitedToken = await login(server, 'limited-binder', 'Binder12345')
      const denied = await server.inject({
        method: 'POST',
        url: '/api/iam/bindings',
        headers: { authorization: `Bearer ${limitedToken}` },
        payload: { roleId: privileged, subjectType: 'user', subjectId: userId, scope: { type: 'system' } }
      })
      expect(denied.statusCode).toBe(403)
    } finally {
      await app.stop()
    }
  })

  it('refuses to delegate a resource the actor does not hold', async () => {
    // Holding `iam.role:grant` only means "may edit grants". Granting a resource
    // the actor does not hold themselves would be privilege escalation, so the
    // endpoint checks the actor's own effective set first.
    const { app, server } = await startRealm()
    try {
      const adminToken = await login(server, 'admin', 'Admin12345')
      const adminHeaders = { authorization: `Bearer ${adminToken}` }

      // A limited role that may grant, but holds only role reading itself.
      const created = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers: adminHeaders,
        payload: { code: 'grant_limited', name: 'Limited Granter' }
      })
      const roleId = created.json().data.id as string
      await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers: adminHeaders,
        payload: { resourceKeys: ['iam.role:list', 'iam.role:read', 'iam.role:grant'] }
      })
      const limitedUser = await createAdminUser(app, 'granter', 'Granter12345', roleId)
      const token = await login(server, 'granter', 'Granter12345')
      const headers = { authorization: `Bearer ${token}` }

      // Delegating a resource it does hold is allowed.
      const held = await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers,
        payload: { resourceKeys: ['iam.role:list', 'iam.role:read', 'iam.role:grant'] }
      })
      expect(held.statusCode).toBe(200)

      // Delegating `operations.tenant:disable` — which it does not hold — is not.
      const escalated = await server.inject({
        method: 'PUT',
        url: `/api/iam/roles/${roleId}/grants/keys`,
        headers,
        payload: { resourceKeys: ['iam.role:list', 'operations.tenant:disable'] }
      })
      expect(escalated.statusCode).toBe(403)

      // The role keeps its original grants: the refused write had no effect.
      const grants = (
        await server.inject({ method: 'GET', url: `/api/iam/roles/${roleId}/grants/keys`, headers: adminHeaders })
      ).json().data
      expect(grants.sort()).toEqual(['admin.iam.role:grant', 'admin.iam.role:list', 'admin.iam.role:read'])
      void limitedUser
    } finally {
      await app.stop()
    }
  })
})

/** Create an Admin-realm user and bind it to one role at system scope. */
async function createAdminUser(
  app: ComlinoApplication,
  username: string,
  password: string,
  roleId: string
): Promise<string> {
  const identity = app.ctx.get('identity') as {
    register(input: { username: string; password: string }): Promise<{ id: string }>
  }
  const iam = app.ctx.get('iam') as {
    createBinding(input: {
      roleId: string
      subjectType: 'user'
      subjectId: string
      scope: { type: 'system' }
    }): Promise<{ id: string }>
  }
  const user = await identity.register({ username, password })
  await iam.createBinding({ roleId, subjectType: 'user', subjectId: user.id, scope: { type: 'system' } })
  return user.id
}

/** Resolve a bootstrap user id through the realm's identity table. */
async function findUserId(app: ComlinoApplication, username: string): Promise<string> {
  const users = app.ctx.get('identity') as { listUsers(tenantId?: string): Promise<Array<{ id: string; username: string }>> }
  const found = (await users.listUsers()).find((user) => user.username === username)
  if (!found) throw new Error(`user ${username} not found`)
  return found.id
}

describe('admin bootstrap persistence', () => {  it('writes the role grants and user bindings the files declare', async () => {
    const { app } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as {
        listRoles(): Promise<Array<{ id: string; code: string; status: string }>>
        listGrants(roleId: string): Promise<Array<{ resourceKey: string; effect: string }>>
        listBindings(roleId?: string): Promise<Array<{ roleId: string; subjectType: string; subjectId: string; scopeType: string; status: string }>>
      }
      const roles = await iam.listRoles()
      const byCode = new Map(roles.map((role) => [role.code, role]))
      expect(byCode.get('sys_admin')?.status).toBe('ACTIVE')
      expect(byCode.get('operator')?.status).toBe('ACTIVE')

      // `administrator: true` receives the whole Admin catalog, not a subset.
      const adminGrants = (await iam.listGrants(byCode.get('sys_admin')!.id)).map((grant) => grant.resourceKey)
      expect(adminGrants).toEqual(
        expect.arrayContaining([
          'admin.iam.role:list',
          'admin.iam.role:create',
          'operations.tenant:list',
          'operations.tenant:disable',
          'admin.audit.operation:list'
        ])
      )
      // The operator only gets exactly what the file lists.
      const operatorGrants = (await iam.listGrants(byCode.get('operator')!.id)).map((grant) => grant.resourceKey)
      expect(operatorGrants.sort()).toEqual(
        ['admin.iam.role:list', 'admin.iam.role:read', 'operations.tenant:list'].sort()
      )

      // Users are bound to their roles at system scope, once.
      const adminUser = await findUserId(app, 'admin')
      const operatorUser = await findUserId(app, 'opt01')
      const adminBindings = await iam.listBindings(byCode.get('sys_admin')!.id)
      expect(adminBindings).toEqual([
        expect.objectContaining({ subjectType: 'user', subjectId: adminUser, scopeType: 'system', status: 'ACTIVE' })
      ])
      const operatorBindings = await iam.listBindings(byCode.get('operator')!.id)
      expect(operatorBindings).toEqual([
        expect.objectContaining({ subjectType: 'user', subjectId: operatorUser, scopeType: 'system', status: 'ACTIVE' })
      ])
    } finally {
      await app.stop()
    }
  })

  it('reports effective resources from the same engine that authorizes requests', async () => {
    const { app, server } = await startRealm()
    try {
      const token = await login(server, 'opt01', 'Opt12345')
      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(me.statusCode).toBe(200)
      const body = me.json().data
      expect(body.realm).toBe('admin')
      // `/api/auth/me` must not include any grant the operator does not hold.
      expect(body.permissions).toContain('iam.role:list')
      expect(body.permissions).not.toContain('iam.role:create')
      expect(body.permissions).not.toContain('operations.tenant:disable')
    } finally {
      await app.stop()
    }
  })

  it('clamps the admin session to the scope the realm serves', async () => {
    const { app, server } = await startRealm()
    try {
      const login = await server.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { username: 'admin', password: 'Admin12345' }
      })
      // The issued session discloses its ceiling; the server re-checks it.
      expect(login.json().data.scope).toBe('system')
      const token = login.json().data.token
      const me = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { authorization: `Bearer ${token}` }
      })
      expect(me.json().data.scope).toEqual({ type: 'system' })
    } finally {
      await app.stop()
    }
  })
})

describe('route access declarations', () => {
  /**
   * Routes an anonymous caller may reach, by `METHOD path`.
   *
   * The list is exhaustive on purpose: adding a public route requires editing it
   * here, so a new unauthenticated endpoint cannot slip in unnoticed. Every other
   * route must declare `authenticated` or `resource`.
   */
  const PUBLIC_ROUTES = new Set([
    // Browser-facing runtime: the sitemap is what tells an anonymous visitor it
    // needs to sign in, and the page/fragment endpoints re-authorize internally.
    'GET /api/sitemap',
    'GET /api/pages/:id',
    'GET /api/fragments/:id',
    // Credential exchange.
    'POST /api/auth/login',
    // Password reset request/confirm for the Admin realm.
    'POST /api/auth/password/forgot',
    'POST /api/auth/password/reset',
    // Idempotent logout: an expired session must still be able to clear its
    // cookies, and revoking an unknown token is a no-op.
    'POST /api/auth/logout',
    // Public client bootstrap: exposes only configured cookie names (not secrets).
    'GET /api/runtime-config',
    // Liveness/readiness for the orchestrator; they expose no business data.
    'GET /health/live',
    'GET /health/ready'
  ])

  it('declares access on every route and keeps the public surface explicit', async () => {
    const { app } = await startRealm()
    try {
      const api = app.ctx.get('api') as unknown as {
        list(): Array<{ id: string; method: string; path: string; access: { type: string } }>
      }
      const routes = api.list()
      expect(routes.length).toBeGreaterThan(20)
      const unexpectedPublic: string[] = []
      const undeclared: string[] = []
      for (const route of routes) {
        if (!route.access || typeof route.access.type !== 'string') undeclared.push(route.id)
        if (route.access?.type !== 'public') continue
        const key = `${route.method.toUpperCase()} ${route.path}`
        if (!PUBLIC_ROUTES.has(key)) unexpectedPublic.push(`${route.id} (${key})`)
      }
      expect(undeclared).toEqual([])
      expect(unexpectedPublic).toEqual([])
      // The allowlisted routes are still present, so the list does not rot.
      const declared = new Set(routes.map((route) => `${route.method.toUpperCase()} ${route.path}`))
      for (const key of PUBLIC_ROUTES) expect(declared.has(key), key).toBe(true)
    } finally {
      await app.stop()
    }
  })
})
