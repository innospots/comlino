import { describe, expect, it } from 'vitest'
import { NotFoundError } from '@comlino/base'
import { DemoProjectService } from '../src/server/project/service/demo-project.service.js'
import { DEMO_PROJECT_FIXTURES } from '../src/server/project/mock/demo-project.mock.js'

describe('DemoProjectService', () => {
  const service = new DemoProjectService()

  it('returns all fixtures with status counts', () => {
    const page = service.list({ page: 1, pageSize: 20 })
    expect(page.total).toBe(DEMO_PROJECT_FIXTURES.length)
    expect(page.items).toHaveLength(DEMO_PROJECT_FIXTURES.length)
    expect(page.summary).toEqual({
      total: DEMO_PROJECT_FIXTURES.length,
      byStatus: { active: 3, paused: 2, done: 1 }
    })
  })

  it('filters by status and keyword', () => {
    expect(service.list({ status: 'paused', page: 1, pageSize: 20 }).items.map((item) => item.projectId)).toEqual([
      'prj-keystone',
      'prj-ember'
    ])
    expect(service.list({ keyword: '权限', page: 1, pageSize: 20 }).items.map((item) => item.projectId)).toEqual([
      'prj-atlas'
    ])
    expect(service.list({ keyword: '苏晚', page: 1, pageSize: 20 }).total).toBe(1)
    expect(service.list({ keyword: '不存在的关键字', page: 1, pageSize: 20 }).items).toEqual([])
  })

  it('paginates without changing the summary', () => {
    const first = service.list({ page: 1, pageSize: 2 })
    const second = service.list({ page: 2, pageSize: 2 })
    expect(first.items).toHaveLength(2)
    expect(second.items).toHaveLength(2)
    expect(first.items[0]?.projectId).not.toBe(second.items[0]?.projectId)
    expect(second.summary.total).toBe(DEMO_PROJECT_FIXTURES.length)
    expect(service.list({ page: 4, pageSize: 2 }).items).toEqual([])
  })

  it('returns one project and reports a missing row as not found', () => {
    expect(service.get('prj-orbit').name).toBe('Orbit 运营工作台')
    expect(() => service.get('prj-missing')).toThrow(NotFoundError)
  })
})
