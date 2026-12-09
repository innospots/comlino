/** JSON Schema for the matching request body. */
export const REGISTER_SCHEMA = {
  type: 'object',
  required: ['username', 'password'],
  properties: {
    username: { type: 'string', minLength: 3 },
    password: { type: 'string', minLength: 8 },
    displayName: { type: 'string' },
    email: { type: 'string' },
    locale: { type: 'string' },
    timezone: { type: 'string' }
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const LOGIN_SCHEMA = {
  type: 'object',
  required: ['username', 'password'],
  properties: { username: { type: 'string', minLength: 3 }, password: { type: 'string', minLength: 8 } },
  additionalProperties: false
}

/** Request body for changing the current password. */
export const PASSWORD_CHANGE_SCHEMA = {
  type: 'object',
  required: ['currentPassword', 'newPassword'],
  properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } },
  additionalProperties: false
}

/** Request body for creating an API key. */
export const API_KEY_CREATE_SCHEMA = {
  type: 'object',
  required: ['name'],
  properties: { name: { type: 'string' }, ttlMs: { type: 'integer', minimum: 1000 } },
  additionalProperties: false
}

/**
 * Request body for switching the active scope.
 *
 * The tenant is required; workspace and project narrow it. Omitting a narrower id
 * clears the corresponding cookie, so switching back up is the same call.
 */
export const SWITCH_SCOPE_SCHEMA = {
  type: 'object',
  required: ['tenantId'],
  properties: {
    tenantId: { type: 'string', minLength: 1 },
    workspaceId: { type: 'string', minLength: 1 },
    projectId: { type: 'string', minLength: 1 }
  },
  additionalProperties: false
}
