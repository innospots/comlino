/**
 * JSON Schema validation via Ajv 2020.
 *
 * Validation errors are mapped to stable field-level details and thrown as
 * ValidationError before any business handler runs. Schema validation is not
 * authorization.
 */
import { Ajv2020 } from 'ajv/dist/2020.js'
import addFormatsImport from 'ajv-formats'
import { CommonCodes, ValidationError, type ErrorDetail } from '@comlino/base'

const ajv: any = new (Ajv2020 as unknown as new (options: unknown) => unknown)({
  allErrors: true,
  strict: false,
  coerceTypes: false,
  removeAdditional: false,
  useDefaults: true
})
;(addFormatsImport as unknown as (instance: unknown) => void)(ajv)

/** Result of schema validation with field-level details. */
export interface ValidationResult<T> {
  valid: boolean
  value?: T
  details?: ErrorDetail[]
}

function pathOf(instancePath: string): string {
  if (!instancePath) return 'body'
  return instancePath.replace(/^\//, '').replaceAll('/', '.')
}

/** Validate data against a JSON Schema and map Ajv errors to stable details. */
export function validateSchema<T>(schema: unknown, data: unknown, field = 'body'): ValidationResult<T> {
  if (schema === undefined || schema === null) return { valid: true, value: data as T }
  const validate = compileCached(schema) as ((value: unknown) => boolean) & {
    errors?: Array<{ instancePath?: string; keyword?: string; message?: string }>
  }
  const valid = validate(data)
  if (valid) return { valid: true, value: data as T }
  const details: ErrorDetail[] = (validate.errors ?? []).map(
    (error: { instancePath?: string; keyword?: string; message?: string }) => ({
      field: `${field}${error.instancePath ? `.${pathOf(error.instancePath)}` : ''}`,
      code: error.keyword ?? 'INVALID',
      message: error.message ?? 'is invalid'
    })
  )
  return { valid: false, details }
}

/** Throw a ValidationError when the schema does not match. */
export function assertSchema<T>(schema: unknown, data: unknown, field = 'body'): T {
  const result = validateSchema<T>(schema, data, field)
  if (!result.valid) {
    throw new ValidationError(result.details ?? [], CommonCodes.VALIDATION_FAILED)
  }
  return result.value as T
}

/** Compile and cache a JSON Schema validator. */
export function compileSchema(schema: unknown): (data: unknown) => boolean {
  try {
    return ajv.compile(schema)
  } catch (error) {
    throw new Error(`Invalid JSON Schema: ${(error as Error).message}`)
  }
}

const compiled = new WeakMap<object, (data: unknown) => boolean>()
function compileCached(schema: unknown): (data: unknown) => boolean {
  if (schema && typeof schema === 'object') {
    const existing = compiled.get(schema as object)
    if (existing) return existing
    const validate = compileSchema(schema)
    compiled.set(schema as object, validate)
    return validate
  }
  return compileSchema(schema)
}
