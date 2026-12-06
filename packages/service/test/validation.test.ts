import { describe, expect, it } from 'vitest'
import { assertSchema, compileSchema, validateSchema } from '@comlino/service'

describe('JSON Schema validation', () => {
  it('returns stable field-level details', () => {
    const result = validateSchema(
      {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string', minLength: 2 } },
        additionalProperties: false
      },
      { name: 'x' },
      'body'
    )
    expect(result.valid).toBe(false)
    expect(result.details?.[0]).toMatchObject({ field: 'body.name', code: 'minLength' })
  })

  it('throws ValidationError through assertSchema', () => {
    expect(() => assertSchema({ type: 'string' }, 1, 'body')).toThrow(/body/)
  })

  it('honors boolean false schemas as reject-all contracts', () => {
    expect(validateSchema(false, 'anything', 'body').valid).toBe(false)
    expect(() => assertSchema(false, 'anything', 'body')).toThrow(/body/)
  })

  it('wraps invalid schema compilation errors', () => {
    expect(() => compileSchema({ type: 'string', pattern: '[' })).toThrow(/Invalid JSON Schema/)
  })
})
