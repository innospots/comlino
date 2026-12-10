/** JSON Schema for the matching request body. */
export const WORKSPACE_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: { code: { type: 'string' }, name: { type: 'string' } },
  additionalProperties: false
}
