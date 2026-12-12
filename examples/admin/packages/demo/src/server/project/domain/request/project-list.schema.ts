/** JSON Schema for the demo project list query. */
export const DEMO_PROJECT_LIST_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', maxLength: 16 },
    keyword: { type: 'string', maxLength: 64 },
    // Query values arrive as strings; the handler parses and clamps them.
    page: { type: 'string', pattern: '^[0-9]+$' },
    pageSize: { type: 'string', pattern: '^[0-9]+$' }
  },
  additionalProperties: false
} as const
