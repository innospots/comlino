/** JSON Schema for the admin preference detail path parameters. */
export const ADMIN_PREFERENCE_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    tenantId: { type: 'string', minLength: 1, maxLength: 32 },
    principalId: { type: 'string', minLength: 1, maxLength: 32 }
  },
  required: ['tenantId', 'principalId'],
  additionalProperties: false
} as const
