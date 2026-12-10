import { describe, expect, it } from 'vitest'
import {
  buildTree,
  intersectFieldPolicies,
  mergePredicates,
  normalizePageQuery,
  pageToOffset,
  parseAcceptLanguage,
  parseScope,
  predicateFields,
  resolveLocale,
  scopeContains,
  scopeKey,
  validatePredicate,
  validateTimezone,
  evaluatePredicate,
  interpolate,
  parseId
} from '@comlino/base'

describe('page query', () => {
  const options = { allowedSorts: ['id', 'createdAt', 'name'], maxPageSize: 50 }

  it('defaults to page 1, size 20 and a stable id tie-breaker', () => {
    expect(normalizePageQuery({}, options)).toEqual({
      page: 1,
      pageSize: 20,
      sort: [
        { field: 'id', direction: 'asc' }
      ]
    })
  })

  it('parses string and array sorts', () => {
    expect(normalizePageQuery({ sort: 'createdAt:desc,name:asc' }, options).sort).toEqual([
      { field: 'createdAt', direction: 'desc' },
      { field: 'name', direction: 'asc' },
      { field: 'id', direction: 'asc' }
    ])
  })

  it('rejects out-of-range and non-integer pagination', () => {
    expect(() => normalizePageQuery({ page: 0 }, options)).toThrow(/page/)
    expect(() => normalizePageQuery({ pageSize: 51 }, options)).toThrow(/pageSize/)
    expect(() => normalizePageQuery({ page: 1.5 }, options)).toThrow(/integer/)
    expect(() => normalizePageQuery({ page: 'abc' }, options)).toThrow(/integer/)
  })

  it('rejects unknown sort fields and directions', () => {
    expect(() => normalizePageQuery({ sort: 'secret:asc' }, options)).toThrow(/not allowed/)
    expect(() => normalizePageQuery({ sort: 'name:sideways' }, options)).toThrow(/direction/)
  })

  it('computes offsets', () => {
    expect(pageToOffset({ page: 3, pageSize: 20 })).toEqual({ offset: 40, limit: 20 })
  })

  it('rejects empty ids', () => {
    expect(() => parseId('')).toThrow(/non-empty/)
    expect(parseId('abc')).toBe('abc')
  })
})

describe('scopes', () => {
  it('parses and validates selectors', () => {
    expect(parseScope({ type: 'tenant', tenantId: 't1' })).toEqual({ type: 'tenant', tenantId: 't1' })
    expect(() => parseScope({ type: 'workspace', tenantId: 't1' })).toThrow(/workspaceId/)
    expect(() => parseScope({ type: 'unknown' })).toThrow(/scope/)
  })

  it('enforces tenant boundaries', () => {
    const tenantA = { type: 'tenant', tenantId: 'a' } as const
    const tenantB = { type: 'tenant', tenantId: 'b' } as const
    const workspace = { type: 'workspace', tenantId: 'a', workspaceId: 'w1' } as const
    const project = { type: 'project', tenantId: 'a', workspaceId: 'w1', projectId: 'p1' } as const
    expect(scopeContains(tenantA, workspace)).toBe(true)
    expect(scopeContains(tenantA, project)).toBe(true)
    expect(scopeContains(tenantB, workspace)).toBe(false)
    expect(scopeContains(workspace, project)).toBe(true)
    expect(scopeContains({ type: 'workspace', tenantId: 'a', workspaceId: 'w2' }, project)).toBe(false)
    expect(scopeContains({ type: 'system' }, project)).toBe(true)
    expect(scopeContains(project, tenantA)).toBe(false)
    expect(scopeContains(project, { ...project, workspaceId: 'w2' })).toBe(false)
  })

  it('produces stable keys', () => {
    expect(scopeKey({ type: 'project', tenantId: 't', workspaceId: 'w', projectId: 'p' })).toBe('project:t:w:p')
  })
})

describe('predicates', () => {
  it('validates and evaluates structured predicates', () => {
    const predicate = validatePredicate({
      op: 'and',
      children: [
        { field: 'status', op: 'eq', values: ['ACTIVE'] },
        { field: 'tenantId', op: 'in', values: ['t1', 't2'] }
      ]
    })
    expect(evaluatePredicate(predicate, { status: 'ACTIVE', tenantId: 't2' })).toBe(true)
    expect(evaluatePredicate(predicate, { status: 'ACTIVE', tenantId: 't3' })).toBe(false)
    expect([...predicateFields(predicate)]).toEqual(['status', 'tenantId'])
  })

  it('rejects unsafe or malformed predicates', () => {
    expect(() => validatePredicate({ field: 'x; drop table', op: 'eq', values: [1] })).toThrow()
    expect(() => validatePredicate({ field: 'x', op: 'like', values: ['%'] })).toThrow(/operator/)
    expect(() => validatePredicate({ op: 'or', children: [] })).toThrow(/children/)
    expect(() => validatePredicate({ field: 'x', op: 'eq', values: [{}] })).toThrow(/scalar/)
    expect(() =>
      validatePredicate({ field: 'secret', op: 'eq', values: [1] }, { fields: ['status'] })
    ).toThrow(/not allowed/)
  })

  it('enforces depth and node limits', () => {
    let predicate: unknown = { field: 'id', op: 'eq', values: ['a'] }
    for (let i = 0; i < 10; i++) predicate = { op: 'and', children: [predicate] }
    expect(() => validatePredicate(predicate, { maxDepth: 3 })).toThrow(/deeply/)
    expect(() => validatePredicate(predicate, { maxNodes: 3 })).toThrow(/many nodes/)
  })

  it('merges predicates with AND', () => {
    const merged = mergePredicates(
      { field: 'tenantId', op: 'eq', values: ['t1'] },
      { field: 'status', op: 'eq', values: ['ACTIVE'] }
    )
    expect(merged.op).toBe('and')
    expect(evaluatePredicate(merged, { tenantId: 't1', status: 'ACTIVE' })).toBe(true)
    expect(evaluatePredicate(merged, { tenantId: 't1', status: 'DELETED' })).toBe(false)
  })

  it('intersects field policies conservatively', () => {
    expect(
      intersectFieldPolicies({ email: 'mask', name: 'read' }, { email: 'omit', phone: 'mask' })
    ).toEqual({ email: 'omit', name: 'read', phone: 'mask' })
  })
})

describe('i18n helpers', () => {
  it('resolves locales by priority and falls back by language', () => {
    expect(
      resolveLocale({ supported: ['en-US', 'zh-CN'], requested: ['zh-CN', 'en-US'] })
    ).toMatchObject({ locale: 'zh-CN', fallback: false })
    expect(resolveLocale({ supported: ['en-US', 'zh-CN'], requested: ['zh-HK'] })).toMatchObject({
      locale: 'zh-CN',
      fallback: true
    })
    expect(resolveLocale({ supported: ['en-US', 'zh-CN'], requested: ['fr-FR'] }).locale).toBe('en-US')
  })

  it('parses Accept-Language quality ordering', () => {
    expect(parseAcceptLanguage('zh-CN;q=0.9, en;q=1.0, *;q=0.1')).toEqual(['en', 'zh-CN'])
    expect(parseAcceptLanguage(undefined)).toEqual([])
  })

  it('interpolates nested values and leaves unknown placeholders', () => {
    expect(interpolate('Hello {{user.name}}, {{missing}}', { user: { name: 'Ada' } })).toBe(
      'Hello Ada, {{missing}}'
    )
  })

  it('validates IANA timezones', () => {
    expect(validateTimezone('Asia/Shanghai')).toBe('Asia/Shanghai')
    expect(validateTimezone(undefined)).toBe('UTC')
    expect(() => validateTimezone('Not/AZone')).toThrow(/timezone/)
  })
})

describe('tree helper', () => {
  it('builds a tree and rejects cycles', () => {
    const tree = buildTree([
      { id: 'a' },
      { id: 'b', parentId: 'a' },
      { id: 'c', parentId: 'b' }
    ])
    expect(tree[0]?.value.id).toBe('a')
    expect(tree[0]?.children[0]?.children[0]?.value.id).toBe('c')
    expect(() => buildTree([{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }])).toThrow(/cycle/)
  })
})
