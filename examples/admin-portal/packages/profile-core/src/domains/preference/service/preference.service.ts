import type { AuthorizationContext } from '@comlino/base'
import { preferenceToModel } from '../mapper/preference.mapper.js'
import type { PreferenceModel } from '../model/preference.model.js'
import type { PreferenceRequest } from '../request/preference.request.js'
import type { PreferenceStore } from '../store/preference.store.js'

/** Realm-neutral preference rules: defaults, normalization and persistence. */
export class PreferenceService {
  constructor(private readonly store: PreferenceStore) {}

  /** Read the caller's preferences, falling back to session/identity defaults. */
  async get(context: AuthorizationContext, principalId: string): Promise<PreferenceModel> {
    const entity = await this.store.find(context, principalId)
    return entity === null ? this.defaults(context) : preferenceToModel(entity)
  }

  /** Merge a partial input with the effective model, then persist it. */
  async update(
    context: AuthorizationContext,
    principalId: string,
    input: PreferenceRequest
  ): Promise<PreferenceModel> {
    const existing = await this.store.findForUpdate(context, principalId)
    const current = existing === null ? this.defaults(context) : preferenceToModel(existing)
    const next = normalize(input, current)
    const entity = await this.store.save(context, principalId, next)
    return preferenceToModel(entity)
  }

  /** Defaults come from the authenticated principal and request locale. */
  defaults(context: AuthorizationContext): PreferenceModel {
    return {
      displayName: context.principal.displayName ?? '个人用户',
      locale: context.locale,
      timezone: context.timezone
    }
  }
}

function pick(value: unknown, fallback: string, maxLength: number): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  if (trimmed === '') return fallback
  return trimmed.slice(0, maxLength)
}

/** Normalize user input; unknown fields are ignored by construction. */
export function normalize(input: PreferenceRequest, fallback: PreferenceModel): PreferenceModel {
  return {
    displayName: pick(input.displayName, fallback.displayName, 128),
    locale: pick(input.locale, fallback.locale, 32),
    timezone: pick(input.timezone, fallback.timezone, 64)
  }
}
