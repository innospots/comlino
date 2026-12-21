import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { ANONYMOUS_PRINCIPAL, type RequestContext } from '@comlino/base'
import { PactorResourceLoader, WebHostService } from '@comlino/web'

const packageRoot = fileURLToPath(new URL('..', import.meta.url))

function context(): RequestContext {
  return {
    applicationId: 'admin-app',
    realm: 'admin',
    requestId: 'test',
    traceId: 'test',
    principal: { id: 'u1', kind: 'user', realm: 'admin' },
    scope: { type: 'system' },
    locale: 'zh-CN',
    timezone: 'UTC'
  }
}

describe('admin user management page', () => {
  it('ships create-user, role assignment, user list and password-reset flows', () => {
    const raw = readFileSync(
      join(packageRoot, 'yaml', 'pages', 'console-users.page.yaml'),
      'utf8'
    )
    const page = parse(raw) as {
      page?: { id?: string; title?: string }
      access?: { type?: string; resource?: string }
      dataSources?: Record<string, { request?: { url?: string } }>
    }
    expect(page.page).toMatchObject({ id: 'comlino.console.users', title: '用户管理' })
    expect(page.access).toEqual({ type: 'resource', resource: 'iam.user:list' })
    expect(page.dataSources?.users?.request?.url).toBe('/api/iam/users')
    expect(page.dataSources?.roles?.request?.url).toBe('/api/iam/roles/options')
    expect(raw).toContain('新建用户')
    expect(raw).toContain('重置密码')
    expect(raw).toContain('MultiSelect')
    expect(raw).toContain('手动设置密码')
    expect(raw).toContain('留空则随机生成')
    expect(raw).toContain('/api/iam/users/${state.resetUserId}/reset-password')
    expect(raw).toContain('temporaryPassword')
    expect(raw).toContain('passwordChangeRequired')
    expect(raw).toContain('重新登录')
  })

  it('stays protected by the user-list resource and loads through the module loader', async () => {
    const loader = new PactorResourceLoader({ allowPagesWithoutSitemap: true })
    await loader.registerModule({ id: '@comlino/ui-admin', root: packageRoot })
    const page = loader.page('comlino.console.users')
    expect(page?.access).toEqual({ type: 'resource', resource: 'iam.user:list' })
    const host = new WebHostService({ applicationId: 'admin-app', loader })
    await expect(host.page('comlino.console.users', context())).rejects.toMatchObject({
      status: { code: 'AUTH.FORBIDDEN' }
    })
    const allowed = new WebHostService({
      applicationId: 'admin-app',
      loader,
      permissions: { effectiveResourceCodes: async () => new Set(['iam.user:list']) }
    })
    await expect(allowed.page('comlino.console.users', context())).resolves.toBeTruthy()
    await expect(
      new WebHostService({ applicationId: 'admin-app', loader }).page('comlino.console.users', {
        ...context(),
        principal: ANONYMOUS_PRINCIPAL
      })
    ).rejects.toMatchObject({ status: { code: 'AUTH.UNAUTHENTICATED' } })
  })
})
