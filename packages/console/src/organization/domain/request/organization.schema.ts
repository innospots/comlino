/** JSON Schema for the matching request body. */
export const ORGANIZATION_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: {
    code: { type: 'string' },
    name: { type: 'string' },
    parentId: { type: 'string' }
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const ORGANIZATION_MEMBER_SCHEMA = {
  type: 'object',
  required: ['userId'],
  properties: { userId: { type: 'string', minLength: 1 } },
  additionalProperties: false
}
