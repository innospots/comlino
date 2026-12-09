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

export const ADMIN_PREFERENCE_DETAIL_SCHEMA = {
  type: 'object',
  properties: {
    tenantId: { type: 'string', minLength: 1, maxLength: 32 },
    principalId: { type: 'string', minLength: 1, maxLength: 32 }
  },
  required: ['tenantId', 'principalId'],
  additionalProperties: false
} as const

export interface AdminPreferenceListQuery {
  tenantId?: string
  page?: number
  pageSize?: number
}

export interface AdminPreferenceDetailParams {
  tenantId: string
  principalId: string
}
