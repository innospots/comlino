import { adminRealmEntities, AdminCredentialEntity, adminContributionSource, createAdminComponents } from '@comlino/admin'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bootstrapAdmin } from '../src/bootstrap.js'
import { ConfigService, type ApplicationConfig } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import type { DatabaseService } from '@comlino/core/database'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleEntities, type AuditService, type IamService } from '@comlino/console'
import { webComponent } from '@comlino/web'

const KEY = Buffer.alloc(32, 31).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 32).toString('base64')
const APP_ID = 'admin-password-test'
const DAY_MS = 24 * 60 * 60 * 1000

async function resourceRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-admin-password-pages-'))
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
`
  )
  await writeFile(
    join(root, 'pages', 'home.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.home
body:
  type: Page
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
  - id: change-password
    type: page
    pageId: comlino.admin.change-password
    path: /change-password
    title: 修改密码
    layout: admin
    hidden: true
  - id: home
    type: page
    pageId: admin.home
    title: 管理台
    layout: admin
  - id: iam
    type: group
    title: 平台管理
    children:
      - id: iam-roles
        type: page
        pageId: admin.roles
        title: 角色
`
  )
  return root
}

async function bootstrapRoot(usersYaml: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-admin-password-boot-'))
  await mkdir(join(root, 'config', 'bootstrap'), { recursive: true })
  await writeFile(
    join(root, 'config', 'bootstrap', 'roles.yaml'),
    `roles:
  - roleCode: sys_admin
    roleName: 系统管理员
    administrator: true
    system: true
  - roleCode: operator
    roleName: 系统运营
    system: true
    resources:
      - admin.iam.role:list
`
  )
  await writeFile(join(root, 'config', 'bootstrap', 'users.yaml'), usersYaml)
  return root
}

function config(root: string): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: APP_ID, name: 'Admin', realm: 'admin', profile: 'unit', defaultLocale: 'zh-CN', timezone: 'UTC' },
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

async function startRealm(usersYaml: string) {
  const root = await resourceRoot()
  const app = new ComlinoApplication({
    applicationId: APP_ID,
    realm: 'admin',
    target: 'admin',
    config: config(root),
    sources: [adminContributionSource({ workspace: false, project: false })],
    components: [
      ...createAdminComponents({
        applicationId: APP_ID,
        capabilities: { workspace: false, project: false }
      }),
      apiComponent(),
      webComponent({ root }),
      httpComponent({
        listen: false,
        after: ['adminEndpoints', 'web', 'identity', 'iam', 'tenants', 'navigation', 'dictionaries', 'settings', 'audit'],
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
  await bootstrapAdmin(app.ctx, {
    root: await bootstrapRoot(usersYaml),
    logger: { info: () => undefined, warn: () => undefined }
  })
  return { app, server: app.ctx.get('http') as HttpServer }
}

function loginRaw(server: HttpServer, username: string, password: string) {
  return server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password }
  })
}

function cookieFrom(response: { headers: Record<string, unknown> }, name: string): string {
  const raw = response.headers['set-cookie']
  const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [String(raw)]
  const entry = values.find((value) => value.startsWith(`${name}=`))
  if (!entry) throw new Error(`missing cookie ${name}`)
  return entry.split(';')[0]!
}

async function userIdOf(app: ComlinoApplication, username: string): Promise<string> {
  const identity = app.ctx.get('identity') as {
    listUsers(): Promise<Array<{ id: string; username: string }>>
  }
  const found = (await identity.listUsers()).find((user) => user.username === username)
  if (!found) throw new Error(`user ${username} not found`)
  return found.id
}

async function setCredentialExpiry(
  app: ComlinoApplication,
  userId: string,
  expiresAt: Date | null
): Promise<void> {
  const db = app.ctx.get('database') as DatabaseService
  await db
    .boundaryRepository(AdminCredentialEntity, { applicationId: APP_ID })
    .nativeUpdate({ userId, type: 'password' }, { expiresAt })
}

describe('admin forced password change', () => {
  it('restricts a bootstrap default password until changed, then requires re-login', async () => {
    const { app, server } = await startRealm(`enabled: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
`)
    try {
      const login = await loginRaw(server, 'admin', 'Admin12345')
      expect(login.statusCode).toBe(200)
      const data = login.json().data as {
        token: string
        passwordChangeRequired: boolean
        passwordExpired: boolean
        user: { passwordChangeRequired: boolean }
      }
      expect(data.passwordChangeRequired).toBe(true)
      expect(data.passwordExpired).toBe(false)
      expect(data.user.passwordChangeRequired).toBe(true)
      const sessionCookie = cookieFrom(login, 'comlino_session')
      const bearer = { authorization: `Bearer ${data.token}` }

      // Restricted sessions can read their state but receive no permissions and
      // cannot reach any business API or page.
      const me = await server.inject({ method: 'GET', url: '/api/auth/me', headers: bearer })
      expect(me.statusCode).toBe(200)
      expect(me.json().data).toMatchObject({
        passwordChangeRequired: true,
        passwordExpired: false,
        permissions: []
      })
      const deniedApi = await server.inject({
        method: 'GET',
        url: '/api/iam/roles',
        headers: { authorization: `Bearer ${data.token}` }
      })
      expect(deniedApi.statusCode).toBe(403)
      expect(deniedApi.json().code).toBe('AUTH.PASSWORD_CHANGE_REQUIRED')
      const deniedCookie = await server.inject({
        method: 'GET',
        url: '/api/iam/roles',
        headers: { cookie: sessionCookie }
      })
      expect(deniedCookie.statusCode).toBe(403)
      expect(deniedCookie.json().code).toBe('AUTH.PASSWORD_CHANGE_REQUIRED')
      const createDenied = await server.inject({
        method: 'POST',
        url: '/api/iam/roles',
        headers: bearer,
        payload: { code: 'should_not_exist', name: 'Should not exist' }
      })
      expect(createDenied.statusCode).toBe(403)
      expect(
        (await (app.ctx.get('iam') as IamService).listRoles()).some((role) => role.code === 'should_not_exist')
      ).toBe(false)

      const sitemap = await server.inject({ method: 'GET', url: '/api/sitemap', headers: bearer })
      expect(sitemap.statusCode).toBe(200)
      const sitemapBody = sitemap.json() as {
        auth: { loginPath: string; passwordChangeRequired?: boolean; passwordChangePath?: string }
        pages: Array<{ id: string }>
        menus: Array<{ id: string }>
        permissions: string[]
      }
      expect(sitemapBody.auth).toMatchObject({
        loginPath: '/login',
        passwordChangeRequired: true,
        passwordChangePath: '/change-password'
      })
      const pageIds = sitemapBody.pages.map((page) => page.id)
      expect(pageIds).toContain('comlino.admin.change-password')
      expect(pageIds).toContain('admin.login')
      expect(pageIds).not.toContain('admin.home')
      expect(pageIds).not.toContain('admin.roles')
      expect(sitemapBody.permissions).toEqual([])
      expect(sitemapBody.menus.map((menu) => menu.id)).not.toContain('home')
      expect(sitemapBody.menus.map((menu) => menu.id)).not.toContain('iam')

      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.home', headers: bearer })).statusCode).toBe(403)
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.home', headers: bearer })).json().code).toBe(
        'AUTH.PASSWORD_CHANGE_REQUIRED'
      )
      expect(
        (await server.inject({ method: 'GET', url: '/api/pages/comlino.admin.change-password', headers: bearer })).statusCode
      ).toBe(200)
      expect((await server.inject({ method: 'GET', url: '/api/pages/admin.login', headers: bearer })).statusCode).toBe(200)

      const wrongCurrent = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: bearer,
        payload: { currentPassword: 'WrongPassword1', newPassword: 'NewAdmin12345' }
      })
      expect(wrongCurrent.statusCode).toBe(401)
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: bearer })).statusCode).toBe(403)

      const unchanged = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: bearer,
        payload: { currentPassword: 'Admin12345', newPassword: 'Admin12345' }
      })
      expect(unchanged.statusCode).toBe(422)
      expect(unchanged.json().code).toBe('CONSOLE.PASSWORD_UNCHANGED')

      const changed = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { cookie: sessionCookie },
        payload: { currentPassword: 'Admin12345', newPassword: 'NewAdmin12345' }
      })
      expect(changed.statusCode).toBe(200)
      expect(changed.json().data).toEqual({ changed: true })
      const clearedRaw = changed.headers['set-cookie']
      const cleared = (Array.isArray(clearedRaw) ? clearedRaw : clearedRaw ? [clearedRaw] : []).join(';')
      expect(cleared).toContain('comlino_session=;')
      expect(cleared).toContain('comlino_csrf=;')
      expect(cleared).toContain('Max-Age=0')

      // Every session is revoked; the old password no longer works and the new
      // password signs in without the restriction.
      expect((await server.inject({ method: 'GET', url: '/api/auth/me', headers: bearer })).statusCode).toBe(401)
      expect((await server.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie: sessionCookie } })).statusCode).toBe(401)
      expect((await loginRaw(server, 'admin', 'Admin12345')).statusCode).toBe(401)
      const relogin = await loginRaw(server, 'admin', 'NewAdmin12345')
      expect(relogin.statusCode).toBe(200)
      expect(relogin.json().data.passwordChangeRequired).toBe(false)
      expect(relogin.json().data.passwordExpired).toBe(false)
      const unlocked = await server.inject({
        method: 'GET',
        url: '/api/iam/roles',
        headers: { authorization: `Bearer ${relogin.json().data.token as string}` }
      })
      expect(unlocked.statusCode).toBe(200)
      // Browser cookie sessions in the Admin realm keep the realm default
      // `system` scope instead of degrading to an unusable `none` scope.
      const reloginCookie = cookieFrom(relogin, 'comlino_session')
      const cookieMe = await server.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: reloginCookie }
      })
      expect(cookieMe.statusCode).toBe(200)
      expect(cookieMe.json().data.scope).toEqual({ type: 'system' })
      expect(cookieMe.json().data.permissions.length).toBeGreaterThan(0)
      const cookieRoles = await server.inject({
        method: 'GET',
        url: '/api/iam/roles',
        headers: { cookie: reloginCookie }
      })
      expect(cookieRoles.statusCode).toBe(200)
      const audit = app.ctx.get('audit') as AuditService
      const changedAudit = await audit.listOperations({ action: 'PASSWORD_CHANGED' })
      expect(changedAudit.total).toBe(1)
    } finally {
      await app.stop()
    }
  })

  it('lets an administrator reset another admin password with a 7-day temporary password', async () => {
    const { app, server } = await startRealm(`enabled: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
  - loginName: target
    password: Target12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
  - loginName: operator
    password: Operator12345
    roleCodes: [operator]
    requirePasswordChange: false
`)
    try {
      const adminLogin = await loginRaw(server, 'admin', 'Admin12345')
      expect(adminLogin.statusCode).toBe(200)
      const admin = { authorization: `Bearer ${adminLogin.json().data.token as string}` }
      const targetLogin = await loginRaw(server, 'target', 'Target12345')
      expect(targetLogin.statusCode).toBe(200)
      const targetToken = targetLogin.json().data.token as string
      const targetId = await userIdOf(app, 'target')
      const adminId = await userIdOf(app, 'admin')

      const operatorLogin = await loginRaw(server, 'operator', 'Operator12345')
      expect(operatorLogin.statusCode).toBe(200)
      const denied = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${targetId}/reset-password`,
        headers: { authorization: `Bearer ${operatorLogin.json().data.token as string}` }
      })
      expect(denied.statusCode).toBe(403)
      // The denied reset has no side effect: the target's session and password stay valid.
      expect((await server.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${targetToken}` } })).statusCode).toBe(200)

      const selfReset = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${adminId}/reset-password`,
        headers: admin
      })
      expect(selfReset.statusCode).toBe(409)
      expect(
        (await server.inject({ method: 'POST', url: '/api/iam/users/usr_missing/reset-password', headers: admin })).statusCode
      ).toBe(404)

      const before = Date.now()
      const reset = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${targetId}/reset-password`,
        headers: admin
      })
      expect(reset.statusCode).toBe(200)
      const result = reset.json().data as { userId: string; temporaryPassword: string; expiresAt: string }
      expect(result.userId).toBe(targetId)
      expect(result.temporaryPassword.length).toBeGreaterThanOrEqual(16)
      expect(result.temporaryPassword).not.toBe('Target12345')
      const expiresAt = new Date(result.expiresAt).getTime()
      expect(expiresAt - before).toBeGreaterThan(7 * DAY_MS - 60_000)
      expect(expiresAt - before).toBeLessThanOrEqual(7 * DAY_MS + 60_000)

      // The target's existing session is revoked and the old password fails.
      expect((await server.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${targetToken}` } })).statusCode).toBe(401)
      expect((await loginRaw(server, 'target', 'Target12345')).statusCode).toBe(401)

      const audit = app.ctx.get('audit') as AuditService
      const auditPage = await audit.listOperations({ action: 'PASSWORD_RESET' })
      expect(auditPage.total).toBe(1)
      expect(auditPage.items[0]).toMatchObject({ actorId: adminId, targetId, success: true })
      expect(JSON.stringify(auditPage)).not.toContain(result.temporaryPassword)

      const tempLogin = await loginRaw(server, 'target', result.temporaryPassword)
      expect(tempLogin.statusCode).toBe(200)
      expect(tempLogin.json().data.passwordChangeRequired).toBe(true)
      expect(tempLogin.json().data.passwordExpired).toBe(false)
      const tempToken = tempLogin.json().data.token as string
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: { authorization: `Bearer ${tempToken}` } })).statusCode).toBe(403)

      const changed = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { authorization: `Bearer ${tempToken}` },
        payload: { currentPassword: result.temporaryPassword, newPassword: 'FinalTarget12345' }
      })
      expect(changed.statusCode).toBe(200)
      expect((await loginRaw(server, 'target', result.temporaryPassword)).statusCode).toBe(401)
      const finalLogin = await loginRaw(server, 'target', 'FinalTarget12345')
      expect(finalLogin.statusCode).toBe(200)
      expect(finalLogin.json().data.passwordChangeRequired).toBe(false)
      expect(finalLogin.json().data.passwordExpired).toBe(false)

      const disabled = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${targetId}/disable`,
        headers: admin
      })
      expect(disabled.statusCode).toBe(200)
      const resetDisabled = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${targetId}/reset-password`,
        headers: admin
      })
      expect(resetDisabled.statusCode).toBe(409)
      expect((await loginRaw(server, 'target', 'FinalTarget12345')).statusCode).toBe(401)
    } finally {
      await app.stop()
    }
  })

  it('enforces credential.expiresAt as an expiry date and allows resetting through the restricted session', async () => {
    const { app, server } = await startRealm(`enabled: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
  - loginName: expired
    password: Expired12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
  - loginName: expiring
    password: Expiring12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
`)
    try {
      // Default credential has no expiresAt: login is unrestricted.
      const expiredLogin = await loginRaw(server, 'expired', 'Expired12345')
      expect(expiredLogin.statusCode).toBe(200)
      expect(expiredLogin.json().data.passwordExpired).toBe(false)

      const expiredId = await userIdOf(app, 'expired')
      await setCredentialExpiry(app, expiredId, new Date(Date.now() - 60_000))

      // Wrong password on an expired credential stays a generic 401.
      expect((await loginRaw(server, 'expired', 'WrongPassword1')).statusCode).toBe(401)
      const expiredAttempt = await loginRaw(server, 'expired', 'Expired12345')
      expect(expiredAttempt.statusCode).toBe(200)
      expect(expiredAttempt.json().data.passwordExpired).toBe(true)
      expect(expiredAttempt.json().data.passwordChangeRequired).toBe(false)
      const expiredToken = expiredAttempt.json().data.token as string
      const expiredHeaders = { authorization: `Bearer ${expiredToken}` }

      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: expiredHeaders })).statusCode).toBe(403)
      const me = await server.inject({ method: 'GET', url: '/api/auth/me', headers: expiredHeaders })
      expect(me.statusCode).toBe(200)
      expect(me.json().data).toMatchObject({ passwordExpired: true, permissions: [] })
      const sitemap = await server.inject({ method: 'GET', url: '/api/sitemap', headers: expiredHeaders })
      expect(sitemap.json().auth).toMatchObject({
        passwordChangeRequired: true,
        passwordChangePath: '/change-password'
      })

      const changed = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: expiredHeaders,
        payload: { currentPassword: 'Expired12345', newPassword: 'Renewed12345' }
      })
      expect(changed.statusCode).toBe(200)
      const renewed = await loginRaw(server, 'expired', 'Renewed12345')
      expect(renewed.statusCode).toBe(200)
      expect(renewed.json().data.passwordExpired).toBe(false)
      expect(renewed.json().data.passwordChangeRequired).toBe(false)
      // Password change clears the expiry again: the credential no longer expires.
      const db = app.ctx.get('database') as DatabaseService
      const credential = await db
        .boundaryRepository(AdminCredentialEntity, { applicationId: APP_ID })
        .findOne({ userId: expiredId, type: 'password' })
      expect(credential?.expiresAt ?? null).toBeNull()

      // A password that expires mid-session immediately restricts that session too.
      const expiringLogin = await loginRaw(server, 'expiring', 'Expiring12345')
      expect(expiringLogin.statusCode).toBe(200)
      const expiringToken = expiringLogin.json().data.token as string
      const expiringHeaders = { authorization: `Bearer ${expiringToken}` }
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: expiringHeaders })).statusCode).toBe(200)
      const expiringId = await userIdOf(app, 'expiring')
      await setCredentialExpiry(app, expiringId, new Date(Date.now() - 60_000))
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: expiringHeaders })).statusCode).toBe(403)
      const midSessionMe = await server.inject({ method: 'GET', url: '/api/auth/me', headers: expiringHeaders })
      expect(midSessionMe.statusCode).toBe(200)
      expect(midSessionMe.json().data.passwordExpired).toBe(true)
    } finally {
      await app.stop()
    }
  })

  it('creates admin users with role bindings and supports manual and generated resets', async () => {
    const { app, server } = await startRealm(`enabled: true
users:
  - loginName: admin
    password: Admin12345
    roleCodes: [sys_admin]
    requirePasswordChange: false
  - loginName: operator
    password: Operator12345
    roleCodes: [operator]
    requirePasswordChange: false
`)
    try {
      const adminLogin = await loginRaw(server, 'admin', 'Admin12345')
      const admin = { authorization: `Bearer ${adminLogin.json().data.token as string}` }
      const iam = app.ctx.get('iam') as IamService
      const roles = await iam.listRoles()
      const sysAdminId = roles.find((role) => role.code === 'sys_admin')!.id

      const operatorLogin = await loginRaw(server, 'operator', 'Operator12345')
      const operator = { authorization: `Bearer ${operatorLogin.json().data.token as string}` }
      const deniedCreate = await server.inject({
        method: 'POST',
        url: '/api/iam/users',
        headers: operator,
        payload: { username: 'denied-admin', password: 'Initial12345' }
      })
      expect(deniedCreate.statusCode).toBe(403)
      expect(
        (await (app.ctx.get('identity') as { listUsers(): Promise<Array<{ username: string }>> }).listUsers()).some(
          (user) => user.username === 'denied-admin'
        )
      ).toBe(false)

      const weak = await server.inject({
        method: 'POST',
        url: '/api/iam/users',
        headers: admin,
        payload: { username: 'weak-user', password: 'short' }
      })
      expect(weak.statusCode).toBe(400)

      const created = await server.inject({
        method: 'POST',
        url: '/api/iam/users',
        headers: admin,
        payload: {
          username: 'newadmin',
          displayName: 'New Admin',
          email: 'newadmin@example.com',
          password: 'Init12345',
          roleIds: [sysAdminId]
        }
      })
      expect(created.statusCode).toBe(201)
      const createdUser = created.json().data as { id: string; username: string; passwordChangeRequired: boolean }
      expect(createdUser).toMatchObject({
        username: 'newadmin',
        displayName: 'New Admin',
        email: 'newadmin@example.com',
        passwordChangeRequired: true
      })
      expect(JSON.stringify(created.json())).not.toContain('passwordHash')

      const duplicate = await server.inject({
        method: 'POST',
        url: '/api/iam/users',
        headers: admin,
        payload: { username: 'newadmin', password: 'Init12345' }
      })
      expect(duplicate.statusCode).toBe(409)

      const rollback = await server.inject({
        method: 'POST',
        url: '/api/iam/users',
        headers: admin,
        payload: { username: 'rollback-user', password: 'Rollback12345', roleIds: ['role_missing'] }
      })
      expect(rollback.statusCode).toBe(404)
      const identity = app.ctx.get('identity') as { listUsers(): Promise<Array<{ username: string }>> }
      expect((await identity.listUsers()).some((user) => user.username === 'rollback-user')).toBe(false)

      const bindings = await iam.listBindings(sysAdminId)
      expect(bindings).toContainEqual(
        expect.objectContaining({ subjectType: 'user', subjectId: createdUser.id, status: 'ACTIVE' })
      )

      // New user first logs in with the initial password, is forced to change it,
      // and after changing + re-login has the bound role's access.
      const firstLogin = await loginRaw(server, 'newadmin', 'Init12345')
      expect(firstLogin.statusCode).toBe(200)
      expect(firstLogin.json().data.passwordChangeRequired).toBe(true)
      const firstToken = firstLogin.json().data.token as string
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: { authorization: `Bearer ${firstToken}` } })).statusCode).toBe(403)
      const firstChanged = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { authorization: `Bearer ${firstToken}` },
        payload: { currentPassword: 'Init12345', newPassword: 'Changed12345' }
      })
      expect(firstChanged.statusCode).toBe(200)
      const normalLogin = await loginRaw(server, 'newadmin', 'Changed12345')
      expect(normalLogin.statusCode).toBe(200)
      expect(normalLogin.json().data.passwordChangeRequired).toBe(false)
      const normalToken = normalLogin.json().data.token as string
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: { authorization: `Bearer ${normalToken}` } })).statusCode).toBe(200)

      // Manual reset: admin sets the temporary password directly.
      const manualReset = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${createdUser.id}/reset-password`,
        headers: admin,
        payload: { password: 'ManualTemp12345' }
      })
      expect(manualReset.statusCode).toBe(200)
      const manual = manualReset.json().data as {
        userId: string
        generated: boolean
        temporaryPassword?: string
        expiresAt: string
      }
      expect(manual.userId).toBe(createdUser.id)
      expect(manual.generated).toBe(false)
      expect(manual.temporaryPassword).toBeUndefined()
      expect(new Date(manual.expiresAt).getTime() - Date.now()).toBeGreaterThan(7 * DAY_MS - 60_000)
      expect((await server.inject({ method: 'GET', url: '/api/auth/me', headers: { authorization: `Bearer ${normalToken}` } })).statusCode).toBe(401)
      expect((await loginRaw(server, 'newadmin', 'Changed12345')).statusCode).toBe(401)
      const manualLogin = await loginRaw(server, 'newadmin', 'ManualTemp12345')
      expect(manualLogin.statusCode).toBe(200)
      expect(manualLogin.json().data.passwordChangeRequired).toBe(true)
      const manualToken = manualLogin.json().data.token as string
      expect((await server.inject({ method: 'GET', url: '/api/iam/roles', headers: { authorization: `Bearer ${manualToken}` } })).statusCode).toBe(403)
      const manualChanged = await server.inject({
        method: 'POST',
        url: '/api/auth/password',
        headers: { authorization: `Bearer ${manualToken}` },
        payload: { currentPassword: 'ManualTemp12345', newPassword: 'FinalAdmin12345' }
      })
      expect(manualChanged.statusCode).toBe(200)
      expect((await loginRaw(server, 'newadmin', 'FinalAdmin12345')).statusCode).toBe(200)

      const sameManual = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${createdUser.id}/reset-password`,
        headers: admin,
        payload: { password: 'FinalAdmin12345' }
      })
      expect(sameManual.statusCode).toBe(422)
      expect(sameManual.json().code).toBe('CONSOLE.PASSWORD_UNCHANGED')

      const shortManual = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${createdUser.id}/reset-password`,
        headers: admin,
        payload: { password: 'short' }
      })
      expect(shortManual.statusCode).toBe(400)

      // An empty password asks the server to generate one.
      const emptyPassword = await server.inject({
        method: 'POST',
        url: `/api/iam/users/${createdUser.id}/reset-password`,
        headers: admin,
        payload: { password: '' }
      })
      expect(emptyPassword.statusCode).toBe(200)
      expect(emptyPassword.json().data.generated).toBe(true)
      expect(typeof emptyPassword.json().data.temporaryPassword).toBe('string')

      const audit = app.ctx.get('audit') as AuditService
      const auditPage = await audit.listOperations({ action: 'PASSWORD_RESET' })
      expect(auditPage.total).toBe(2)
      expect(JSON.stringify(auditPage)).not.toContain('ManualTemp12345')
    } finally {
      await app.stop()
    }
  })
})
