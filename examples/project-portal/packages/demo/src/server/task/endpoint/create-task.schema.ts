/** JSON Schema for the create-task request body. */
export const CREATE_TASK_SCHEMA = {
  type: 'object',
  required: ['title', 'detail'],
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 128 },
    detail: { type: 'string', minLength: 1, maxLength: 512 },
    status: { type: 'string', enum: ['OPEN', 'DONE'] }
  },
  additionalProperties: false
} as const
