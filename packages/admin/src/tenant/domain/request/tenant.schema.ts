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
