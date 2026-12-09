/** JSON Schema for the create-note request body. */
export const CREATE_NOTE_SCHEMA = {
  type: 'object',
  required: ['title', 'content'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 128 },
    content: { type: 'string', minLength: 1, maxLength: 512 }
  },
  additionalProperties: false
} as const
