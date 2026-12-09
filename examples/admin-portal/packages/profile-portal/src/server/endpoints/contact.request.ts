import type { ContactRequest } from '@example/profile-core'

export type { ContactRequest }

export const CONTACT_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    email: { type: 'string', maxLength: 256 },
    phone: { type: 'string', maxLength: 32 },
    website: { type: 'string', maxLength: 256 }
  },
  additionalProperties: false
} as const
