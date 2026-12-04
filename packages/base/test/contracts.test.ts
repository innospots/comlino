import { describe, expect, it } from 'vitest'
import {
  AuthCodes,
  BusinessError,
  CommonCodes,
  ComlinoError,
  ConflictError,
  InfrastructureError,
  NotFoundError,
  ResourceCodes,
  StatusRegistry,
  SystemCodes,
  ValidationError,
  defineCodes,
  failure,
  normalizeError,
  pageResult,
  success
} from '@comlino/base'

describe('status codes', () => {
  it('builds stable namespaced codes', () => {
    const codes = defineCodes('CRM', {
      NAME_EXISTS: { httpStatus: 409, messageKey: 'crm.nameExists' }
    })
    expect(codes.NAME_EXISTS.code).toBe('CRM.NAME_EXISTS')
    expect(codes.NAME_EXISTS.httpStatus).toBe(409)
    expect(Object.isFrozen(codes.NAME_EXISTS)).toBe(true)
    expect(Object.isFrozen(codes)).toBe(true)
  })

  it('rejects lower-case namespaces and invalid http status', () => {
    expect(() => defineCodes('crm', { X: { httpStatus: 200, messageKey: 'x' } })).toThrow(/namespace/)
    expect(() => defineCodes('CRM', { bad: { httpStatus: 200, messageKey: 'x' } })).toThrow(/name/)
    expect(() => defineCodes('CRM', { X: { httpStatus: 42, messageKey: 'x' } })).toThrow(/HTTP/)
  })

  it('detects duplicate codes at startup', () => {
    const registry = new StatusRegistry()
    registry.register(CommonCodes)
    expect(() => registry.register(CommonCodes)).toThrow(/Duplicate status code/)
    expect(registry.find('COMMON.INVALID_ARGUMENT')?.httpStatus).toBe(400)
    expect(() => registry.find('MISSING.CODE')).not.toThrow()
    expect(() => registry.require('MISSING.CODE')).toThrow(/Unknown/)
  })

  it('freezes the registry after collection', () => {
    const registry = new StatusRegistry()
    registry.freeze()
    expect(() => registry.register(AuthCodes)).toThrow(/frozen/)
  })

  it('reports missing translations', () => {
    const registry = new StatusRegistry()
    registry.register(CommonCodes)
    expect(registry.missingMessages(new Set(['common.ok']))).toContain('common.invalidArgument')
  })
})

describe('exceptions', () => {
  it('keeps status, args and cause without exposing internals', () => {
    const cause = new Error('SQL select * from secrets')
    const error = new BusinessError(ResourceCodes.CONFLICT, { name: 'x' }, { cause })
    expect(error.status.code).toBe('RESOURCE.CONFLICT')
    expect(error.args).toEqual({ name: 'x' })
    expect(error.cause).toBe(cause)
    expect(error.toPayload()).toMatchObject({
      code: 'RESOURCE.CONFLICT',
      httpStatus: 409,
      messageKey: 'resource.conflict'
    })
    expect(JSON.stringify(error.toPayload())).not.toContain('select *')
  })

  it('normalises unknown errors to safe internal errors', () => {
    const normalized = normalizeError(new Error('database password=secret'))
    expect(normalized).toBeInstanceOf(InfrastructureError)
    expect(normalized.status.code).toBe('SYSTEM.INTERNAL_ERROR')
    expect(normalized.expected).toBe(false)
    expect(normalized.toPayload().messageKey).toBe('system.internalError')
  })

  it('supports validation details', () => {
    const error = new ValidationError([{ field: 'name', code: 'REQUIRED', message: 'required' }])
    expect(error.details).toHaveLength(1)
    expect(error.status.code).toBe('COMMON.VALIDATION_FAILED')
  })

  it('provides semantic subclasses without one class per code', () => {
    expect(new NotFoundError().status.code).toBe('RESOURCE.NOT_FOUND')
    expect(new ConflictError().status.code).toBe('RESOURCE.CONFLICT')
    expect(new ComlinoError(SystemCodes.INTERNAL_ERROR).name).toBe('ComlinoError')
  })
})

describe('result envelopes', () => {
  it('builds success and failure envelopes', () => {
    expect(success({ id: 1 }, 'req-1')).toEqual({
      success: true,
      code: 'OK',
      data: { id: 1 },
      requestId: 'req-1'
    })
    expect(failure(CommonCodes.INVALID_ARGUMENT, 'bad', 'req-2')).toMatchObject({
      success: false,
      code: 'COMMON.INVALID_ARGUMENT',
      requestId: 'req-2'
    })
    expect(failure(CommonCodes.INVALID_ARGUMENT, 'bad', 'r', [])).not.toHaveProperty('details')
  })

  it('validates page results', () => {
    expect(pageResult([1, 2], 2, 1, 20)).toEqual({ items: [1, 2], total: 2, page: 1, pageSize: 20 })
    expect(() => pageResult([], -1, 1, 20)).toThrow(/total/)
  })
})
