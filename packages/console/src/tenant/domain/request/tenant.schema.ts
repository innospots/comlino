/** JSON Schema for the matching request body. */
export const TENANT_TRANSFER_SCHEMA = {
  type: 'object',
  required: ['userId'],
  properties: { userId: { type: 'string', minLength: 1 } },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const INVITATION_CREATE_SCHEMA = {
  type: 'object',
  required: ['identity'],
  properties: {
    identity: { type: 'string', minLength: 1 },
    roleTemplateRef: { type: 'string' }
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const INVITATION_ACCEPT_SCHEMA = {
  type: 'object',
  required: ['token'],
  properties: { token: { type: 'string', minLength: 1 } },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const PROFILE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    displayName: { type: 'string' },
    avatar: { type: 'string' },
    description: { type: 'string' },
    contactName: { type: 'string' },
    contactEmail: { type: 'string' },
    locale: { type: 'string' },
    timezone: { type: 'string' },
    legalName: { type: 'string' },
    registrationNo: { type: 'string' },
    industry: { type: 'string' },
    address: { type: 'string' },
    metadata: { type: 'object' }
  },
  additionalProperties: false
}

/** Request body for creating a tenant. */
export const TENANT_CREATE_SCHEMA = {
  type: 'object',
  required: ['name', 'code'],
  properties: {
    name: { type: 'string' },
    code: { type: 'string' },
    type: { type: 'string', enum: ['PERSONAL', 'TEAM', 'ORGANIZATION', 'ENTERPRISE', 'OTHER'] }
  },
  additionalProperties: false
}
