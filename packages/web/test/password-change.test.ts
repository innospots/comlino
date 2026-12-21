import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ANONYMOUS_PRINCIPAL, SESSION_RESTRICTIONS, type RequestContext } from '@comlino/base'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function root(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-web-password-'))
  dirs.push(dir)
  await mkdir(join(dir, 'pages'), { recursive: true })
  await mkdir(join(dir, 'fragments'), { recursive: true })
  await writeFile(
    join(dir, 'pages', 'login.page.yaml'),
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
    join(dir, 'pages', 'change.page.yaml'),
    `dsl: '1.0'
page:
  id: comlino.admin.change-password
access:
  type: public
body:
  type: Page
`
  )
  await writeFile(
    join(dir, 'pages', 'home.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.home
body:
  type: Page
`
  )
  await writeFile(
    join(dir, 'pages', 'roles.page.yaml'),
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
    join(dir, 'pages', 'public.page.yaml'),
    `dsl: '1.0'
page:
  id: admin.public
access:
  type: public
body:
  type: FragmentRef
  props:
    id: public-fragment
`
  )
  await writeFile(join(dir, 'fragments', 'public-fragment.yaml'), 'id: public-fragment\ntype: Text\n')
  await writeFile(join(dir, 'fragments', 'private-fragment.yaml'), 'id: private-fragment\ntype: Text\n')
  await writeFile(
    join(dir, 'sitemap.yaml'),
    `pages:
  - id: admin.login
    path: /login
  - id: comlino.admin.change-password
    path: /admin/change-password
  - id: admin.home
    path: /
  - id: admin.roles
    path: /roles
    resource: iam.role:list
  - id: admin.public
    path: /public
menus:
  - id: change-password
    type: page
    pageId: comlino.admin.change-password
    path: /change-password
    title: 修改密码
    hidden: true
  - id: login
    type: page
    pageId: admin.login
    path: /login
    title: 登录
    hidden: true
  - id: home
    type: page
    pageId: admin.home
    title: 管理台
  - id: roles
    type: page
    pageId: admin.roles
    title: 角色
`
  )
  return dir
}

function context(restrictions?: ReadonlyArray<'PASSWORD_CHANGE_REQUIRED'>): RequestContext {
  return {
    applicationId: 'app',
    realm: 'admin',
    requestId: 'r',
    traceId: 't',
    principal: { id: 'u1', kind: 'user', realm: 'admin' },
    scope: { type: 'system' },
    locale: 'zh-CN',
    timezone: 'UTC',
    ...(restrictions ? { sessionRestrictions: restrictions } : {})
  }
}

const permissions = {
  effectiveResourceCodes: async () => new Set(['iam.role:list'])
}

describe('web host password-change restriction', () => {
  it('serves only the change-password page and public shell to restricted sessions', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({ applicationId: 'app', loader, permissions })
    const restricted = context([SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED])

    const sitemap = await host.mergedSitemap(restricted)
    expect(sitemap.auth).toEqual({
      loginPath: '/login',
      passwordChangeRequired: true,
      passwordChangePath: '/change-password'
    })
    expect(sitemap.pages.map((page) => page.id)).toEqual(
      expect.arrayContaining(['admin.login', 'comlino.admin.change-password', 'admin.public'])
    )
    expect(sitemap.pages.map((page) => page.id)).not.toContain('admin.home')
    expect(sitemap.pages.map((page) => page.id)).not.toContain('admin.roles')
    expect(sitemap.permissions).toEqual([])
    expect(sitemap.menus.map((menu) => menu.id)).toEqual(
      expect.arrayContaining(['change-password', 'login'])
    )
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('home')
    expect(sitemap.menus.map((menu) => menu.id)).not.toContain('roles')

    await expect(host.page('admin.home', restricted)).rejects.toMatchObject({
      status: { code: 'AUTH.PASSWORD_CHANGE_REQUIRED', httpStatus: 403 }
    })
    await expect(host.page('admin.roles', restricted)).rejects.toMatchObject({
      status: { code: 'AUTH.PASSWORD_CHANGE_REQUIRED' }
    })
    await expect(host.page('comlino.admin.change-password', restricted)).resolves.toBeTruthy()
    await expect(host.page('admin.login', restricted)).resolves.toBeTruthy()
    await expect(host.page('admin.public', restricted)).resolves.toBeTruthy()

    await expect(host.fragmentResource('private-fragment', restricted)).rejects.toMatchObject({
      status: { code: 'AUTH.PASSWORD_CHANGE_REQUIRED' }
    })
    await expect(host.fragmentResource('public-fragment', restricted)).resolves.toBeTruthy()

    const entries = await host.sitemap(restricted)
    expect(entries.map((entry) => entry.id)).not.toContain('admin.home')
    expect(entries.map((entry) => entry.id)).not.toContain('admin.roles')
    expect(entries.map((entry) => entry.id)).toContain('admin.public')
  })

  it('keeps normal users and anonymous visitors unchanged', async () => {
    const loader = new PactorResourceLoader()
    await loader.load(await root())
    const host = new WebHostService({ applicationId: 'app', loader, permissions })

    const sitemap = await host.mergedSitemap(context())
    expect(sitemap.auth).toEqual({ loginPath: '/login' })
    expect(sitemap.pages.map((page) => page.id)).toEqual(
      expect.arrayContaining(['admin.home', 'admin.roles', 'admin.login'])
    )
    expect(sitemap.menus.map((menu) => menu.id)).toContain('home')
    expect(sitemap.menus.map((menu) => menu.id)).toContain('roles')
    await expect(host.page('admin.home', context())).resolves.toBeTruthy()

    const anonymous = await host.mergedSitemap({
      ...context(),
      principal: ANONYMOUS_PRINCIPAL
    })
    expect(anonymous.auth).toEqual({ loginPath: '/login' })
    expect(anonymous.pages.map((page) => page.id)).not.toContain('admin.home')
    expect(anonymous.pages.map((page) => page.id)).toContain('admin.login')
  })
})
