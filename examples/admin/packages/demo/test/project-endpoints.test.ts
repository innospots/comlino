import { describe, expect, it } from 'vitest'
import type { Context } from 'cordis'
import {
  AUTHORIZATION_CONTEXT_BRAND,
  AuthorizationError,
  type AuthorizationContext,
  type RequestContext
} from '@comlino/base'
import { ApiRegistry, type RouteRequest } from '@comlino/service'
import { registerDemoProjectEndpoints } from '../src/server/project/endpoint/register-project-endpoints.js'
import { DemoProjectService } from '../src/server/project/service/demo-project.service.js'
import {
  DEMO_PROJECT_LIST,
  DEMO_PROJECT_READ
} from '../src/server/project/project.constants.js'

type ProjectServicePort = Pick<DemoProjectService, 'list' | 'get'>

function createRegistry(projects: ProjectServicePort): ApiRegistry {
  const api = new ApiRegistry()
  const context = {
    get: (name: string) => (name === 'api' ? api : undefined)
  } as unknown as Context
  registerDemoProjectEndpoints(context, projects as DemoProjectService)
  return api
}

const baseContext: RequestContext = {
  applicationId: 'example-admin',
  realm: 'admin',
  requestId: 'test-request',
  traceId: 'test-trace',
  principal: { id: 'admin-1', kind: 'user', displayName: 'Admin' },
  scope: { type: 'system' },
  locale: 'zh-CN',
  timezone: 'UTC'
}

function authorization(resource: string): AuthorizationContext {
  return {
    ...baseContext,
    [AUTHORIZATION_CONTEXT_BRAND]: true,
    resource,
    policyVersion: 'test',
    rowPredicate: { op: 'and', children: [] },
    fields: {}
  }
}

function request(authenticated: AuthorizationContext | undefined): RouteRequest {
  return {
    context: baseContext,
    ...(authenticated !== undefined ? { authorization: authenticated } : {}),
    query: {},
    body: {},
    params: {},
    headers: {},
    signal: new AbortController().signal,
    requestId: baseContext.requestId
  }
}

async function invoke(
  api: ApiRegistry,
  id: string,
  input: RouteRequest
): Promise<unknown> {
  const route = api.find(id)
  if (route === undefined) throw new Error(`route ${id} was not registered`)
  const handler = route.handler as unknown as (value: RouteRequest) => unknown
  return handler(input)
}

describe('demo project endpoints', () => {
  it('declares resource access at system scope for every route', () => {
    const api = createRegistry(new DemoProjectService())
    expect(api.list().map((route) => route.id)).toEqual([
      'example.admin.demo.projects.list',
      'example.admin.demo.projects.read'
    ])
    expect(api.find('example.admin.demo.projects.list')?.access).toEqual({
      type: 'resource',
      resource: DEMO_PROJECT_LIST,
      scope: 'system'
    })
    expect(api.find('example.admin.demo.projects.read')?.access).toEqual({
      type: 'resource',
      resource: DEMO_PROJECT_READ,
      scope: 'system'
    })
  })

  it('lists mock projects through the service', async () => {
    const api = createRegistry(new DemoProjectService())
    const result = (await invoke(
      api,
      'example.admin.demo.projects.list',
      { ...request(authorization(DEMO_PROJECT_LIST)), query: { status: 'paused', page: '1', pageSize: '10' } }
    )) as { items: Array<{ projectId: string }>; total: number; summary: { paused: number } }

    expect(result.items.map((item) => item.projectId)).toEqual(['prj-keystone', 'prj-ember'])
    expect(result.total).toBe(2)
    expect(result.summary.paused).toBe(2)
  })

  it('reads one project with milestones', async () => {
    const api = createRegistry(new DemoProjectService())
    const result = (await invoke(api, 'example.admin.demo.projects.read', {
      ...request(authorization(DEMO_PROJECT_READ)),
      params: { projectId: 'prj-orbit' }
    })) as { projectId: string; milestones: unknown[] }

    expect(result.projectId).toBe('prj-orbit')
    expect(result.milestones).toHaveLength(4)
  })

  it('stops before the service when authorization is missing', async () => {
    const unexploded: ProjectServicePort = {
      list: () => {
        throw new Error('service must not run without authorization')
      },
      get: () => {
        throw new Error('service must not run without authorization')
      }
    }
    const api = createRegistry(unexploded)

    await expect(
      invoke(api, 'example.admin.demo.projects.list', request(undefined))
    ).rejects.toBeInstanceOf(AuthorizationError)
    await expect(
      invoke(api, 'example.admin.demo.projects.read', {
        ...request(undefined),
        params: { projectId: 'prj-orbit' }
      })
    ).rejects.toBeInstanceOf(AuthorizationError)
  })
})
