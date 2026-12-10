/** Request body for creating a project. */
export const PROJECT_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: { code: { type: 'string' }, name: { type: 'string' } },
  additionalProperties: false
}
