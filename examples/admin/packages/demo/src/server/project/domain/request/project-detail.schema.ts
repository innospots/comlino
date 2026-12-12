/** JSON Schema for the demo project detail path params. */
export const DEMO_PROJECT_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    projectId: { type: 'string', pattern: '^[a-z0-9-]{3,32}$' }
  },
  required: ['projectId'],
  additionalProperties: false
} as const
