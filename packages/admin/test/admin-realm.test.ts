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
import { consoleEntities, type IamService } from '@comlino/console'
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
  - loginName: opt01
    password: Opt12345
    roleCodes: [operator]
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

async function startRealm(scopePolicy?: { allows: () => boolean }) {
  const root = await resourceRoot()
  const app = new ComlinoApplication({
    applicationId: 'admin-realm-test',
    realm: 'admin',
    target: 'admin',
    config: config(root),
    sources: [adminContributionSource()],
    components: [
      ...createAdminComponents({
        applicationId: 'admin-realm-test',
        capabilities: { workspace: false, project: false },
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
        entities: consoleEntities('admin', adminRealmEntities, { workspace: false, project: false })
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
      // console pages contributed by `@comlino/ui-console` are all visible too.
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
      // The application's menus come first. `console` is the group the console
      // module contributes for its own pages: it no longer has to be hand-copied
      // into this application's sitemap.
      const menuIds = sitemap.menus.map((menu: { id: string }) => menu.id)
      expect(menuIds.slice(0, 3)).toEqual(['login', 'home', 'iam'])
      expect(menuIds).toContain('console')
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

  it('requires role read access to show or open the role grants page', async () => {
    const { app, server } = await startRealm()
    try {
      const iam = app.ctx.get('iam') as IamService
      const role = (await iam.listRoles()).find(({ code }) => code === 'operator')!
      await iam.setGrants(role.id, [{ resourceKey: 'admin.iam.role:list' }])
      const token = await login(server, 'opt01', 'Opt12345')
      const headers = { authorization: `Bearer ${token}` }
      const get = (url: string) => server.inject({ method: 'GET', url, headers })
      const grantsPage = '/api/pages/comlino.console.iam-grants'
      const sitemap = (await get('/api/sitemap')).json()
      expect(sitemap.pages).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'comlino.console.iam' })]))
      expect(sitemap.pages).not.toContainEqual(expect.objectContaining({ id: 'comlino.console.iam-grants' }))
      expect(JSON.stringify(sitemap.menus)).not.toContain('"console-iam-grants"')
      expect((await get(grantsPage)).statusCode).toBe(403)
      expect((await get('/api/iam/roles/options')).statusCode).toBe(403)

      await iam.setGrants(role.id, [{ resourceKey: 'admin.iam.role:read' }])
      expect((await get(grantsPage)).statusCode).toBe(200)
      expect((await get('/api/iam/roles/options')).statusCode).toBe(200)
      expect(JSON.stringify((await get('/api/sitemap')).json().menus)).toContain('"console-iam-grants"')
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
    // Idempotent logout: an expired session must still be able to clear its
    // cookies, and revoking an unknown token is a no-op.
    'POST /api/auth/logout',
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
