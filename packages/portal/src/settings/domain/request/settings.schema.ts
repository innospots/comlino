/** JSON Schema for the matching request body. */
export const PREFERENCE_UPDATE_SCHEMA = {
  type: 'object',
  required: ['value'],
  properties: { value: {} },
  additionalProperties: false
}
