import { describe, expect, it } from 'vitest'
import {
  cookiePolicyFromConfig,
  parseCookieHeader,
  parseScopeSelector,
  resolveCookieNames,
  scopeCookies,
  sessionCookies,
  DEFAULT_COOKIE_NAMES
} from '@comlino/service/context'

const customNames = {
  session: 'app_session',
  csrf: 'app_csrf',
  tenant: 'app_tenant',
  workspace: 'app_workspace',
  project: 'app_project'
}

describe('configurable cookie names', () => {
  it('falls back to defaults for omitted names', () => {
    expect(resolveCookieNames()).toEqual(DEFAULT_COOKIE_NAMES)
    expect(resolveCookieNames({ csrf: 'app_csrf' })).toEqual({
      ...DEFAULT_COOKIE_NAMES,
      csrf: 'app_csrf'
    })
    // Invalid names are ignored by the resolver; config validation rejects them earlier.
    expect(resolveCookieNames({ session: 'bad name' }).session).toBe(DEFAULT_COOKIE_NAMES.session)
  })

  it('serializes login and scope cookies with configured names', () => {
    const policy = cookiePolicyFromConfig({ secure: false, sameSite: 'lax', names: customNames })
    const login = sessionCookies({ token: 'tok', csrfToken: 'csrf', maxAge: 60 }, policy)
    expect(login[0]).toMatch(/^app_session=tok; Path=\/; Max-Age=60; HttpOnly; SameSite=Lax$/)
    expect(login[1]).toMatch(/^app_csrf=csrf; Path=\/; Max-Age=60; SameSite=Lax$/)
    expect(login.join(';')).not.toContain('comlino_')

    const scope = scopeCookies(
      { type: 'project', tenantId: 't1', workspaceId: 'w1', projectId: 'p1' },
      policy
    )
    expect(scope).toEqual([
      'app_tenant=t1; Path=/; SameSite=Lax',
      'app_workspace=w1; Path=/; SameSite=Lax',
      'app_project=p1; Path=/; SameSite=Lax'
    ])
    const pairs = scope.map((cookie) => cookie.split(';')[0]).join('; ')
    expect(parseCookieHeader(pairs)).toEqual({
      app_tenant: 't1',
      app_workspace: 'w1',
      app_project: 'p1'
    })
  })

  it('reads scope selectors from configured cookie names only', () => {
    const selector = parseScopeSelector({
      cookieHeader: 'comlino_tenant=legacy; app_tenant=t1; app_workspace=w1',
      cookieNames: customNames
    })
    expect(selector).toEqual({ type: 'workspace', tenantId: 't1', workspaceId: 'w1' })
    expect(parseScopeSelector({ cookieHeader: 'comlino_tenant=legacy' })).toEqual({
      type: 'tenant',
      tenantId: 'legacy'
    })
  })
})
