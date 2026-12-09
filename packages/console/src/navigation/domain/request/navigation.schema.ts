/** JSON Schema for the matching request body. */
export const NAVIGATION_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    labelOverride: { type: 'string' },
    sortOrder: { type: 'integer' },
    enabled: { type: 'boolean' },
    parentCode: { type: ['string', 'null'] }
  },
  additionalProperties: false
}
