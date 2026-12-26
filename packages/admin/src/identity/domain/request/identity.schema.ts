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

/** Request body for creating an Admin user in the current realm. */
export const CREATE_USER_SCHEMA = {
  type: 'object',
  required: ['username', 'password'],
  properties: {
    username: { type: 'string', minLength: 3, maxLength: 64 },
    password: { type: 'string', minLength: 8, maxLength: 128 },
    displayName: { type: 'string', maxLength: 128 },
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    userType: { type: 'string', maxLength: 32 },
    realm: { type: 'string', maxLength: 32 },
    roleIds: {
      type: 'array',
      items: { type: 'string', minLength: 1 },
      uniqueItems: true,
      maxItems: 32
    }
  },
  additionalProperties: false
}

/**
 * Optional reset-password body. An omitted/empty/null password asks the server
 * to generate one; a non-empty string sets the password manually.
 */
export const RESET_PASSWORD_SCHEMA = {
  type: 'object',
  properties: {
    password: {
      anyOf: [
        { type: 'string', minLength: 8, maxLength: 128 },
        { type: 'string', enum: [''] },
        { type: 'null' }
      ]
    }
  },
  additionalProperties: false
}

/** JSON Schema for sending a contact verification code. */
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
