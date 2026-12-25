/** JSON Schema for the matching request body. */
export const REGISTER_SCHEMA = {
  type: 'object',
  required: ['password'],
  properties: {
    username: { type: 'string', minLength: 3 },
    password: { type: 'string', minLength: 8, maxLength: 128 },
    displayName: { type: 'string' },
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 },
    locale: { type: 'string' },
    timezone: { type: 'string' }
  },
  additionalProperties: false
}

/** JSON Schema for sending a registration or contact verification code. */
export const CONTACT_OTP_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 }
  },
  additionalProperties: false
}

/** JSON Schema for verifying and binding a contact identifier. */
export const CONTACT_BIND_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 }
  },
  additionalProperties: false
}

/** JSON Schema for requesting a password reset code. */
export const PASSWORD_FORGOT_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 }
  },
  additionalProperties: false
}

/** JSON Schema for resetting a password with a verification code. */
export const PASSWORD_RESET_SCHEMA = {
  type: 'object',
  required: ['code', 'newPassword'],
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    code: { type: 'string', minLength: 6, maxLength: 128 },
    newPassword: { type: 'string', minLength: 8, maxLength: 128 }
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
