/** JSON Schema for the matching request body. */
export const SETTING_UPDATE_SCHEMA = {
  type: 'object',
  required: ['value', 'scope'],
  properties: {
    scope: { type: 'string', enum: ['app', 'tenant'] },
    value: {}
  },
  additionalProperties: false
}

/** JSON Schema for the matching request body. */
export const PREFERENCE_UPDATE_SCHEMA = {
  type: 'object',
  required: ['value'],
  properties: { value: {} },
  additionalProperties: false
}
