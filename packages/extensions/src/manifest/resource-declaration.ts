/**
 * Resource catalog declaration validation.
 *
 * One compiled Draft 2020-12 validator shared by deployment startup and tooling.
 * The JSON Schema is mirrored in `schemas/config/resource-declaration.schema.json`.
 */
import { Ajv2020 } from 'ajv/dist/2020.js'
import { resourceDeclarationSchema } from './resource-declaration.schema.js'

/** One schema violation, with the instance path when available. */
export interface ResourceDeclarationIssue {
  code: string
  message: string
  path?: string
}

export interface ResourceDeclarationValidation {
  valid: boolean
  issues: ReadonlyArray<ResourceDeclarationIssue>
}

const ajv = new Ajv2020({ allErrors: true, strict: false })
const validate = ajv.compile(resourceDeclarationSchema) as ((value: unknown) => boolean) & {
  errors?: ReadonlyArray<{ instancePath?: string; message?: string }> | null
}

/** Validate one `resource-catalog.yaml` document. */
export function validateResourceDeclaration(value: unknown): ResourceDeclarationValidation {
  const valid = validate(value)
  if (valid) return { valid: true, issues: [] }
  return {
    valid: false,
    issues: (validate.errors ?? []).map((error) => ({
      code: 'RESOURCE_DECLARATION',
      message: `${error.instancePath || '$'} ${error.message ?? 'is invalid'}`,
      ...(error.instancePath !== undefined ? { path: error.instancePath } : {})
    }))
  }
}
