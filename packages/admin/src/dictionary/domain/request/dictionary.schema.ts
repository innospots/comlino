/** JSON Schema for the matching request body. */
export const DICTIONARY_SCHEMA = {
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['value', 'labelI18n'],
        properties: {
          value: { type: 'string', minLength: 1 },
          labelI18n: { type: 'object', additionalProperties: { type: 'string' } },
          sortOrder: { type: 'integer' }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
}
