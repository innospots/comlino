/** JSON Schema for the admin preference list query. */
export const ADMIN_PREFERENCE_LIST_SCHEMA = {
  type: 'object',
  properties: {
    tenantId: { type: 'string', maxLength: 32 },
    // Query values arrive as strings; the handler parses and clamps them.
    page: { type: 'string', pattern: '^[0-9]+$' },
    pageSize: { type: 'string', pattern: '^[0-9]+$' }
  },
  additionalProperties: false
} as const
