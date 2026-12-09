import type { PreferenceRequest } from '@example/profile-core'

export type { PreferenceRequest }

export const PREFERENCE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    displayName: { type: 'string', maxLength: 128 },
    locale: { type: 'string', maxLength: 32 },
    timezone: { type: 'string', maxLength: 64 }
  },
  additionalProperties: false
} as const
