/**
 * Settings resolution and validation.
 *
 * Values resolve user > tenant > application > definition default. Security-floor
 * definitions cannot be weakened by lower scopes; secret values require the secret
 * service rather than plaintext settings.
 */
import { CommonCodes, ConflictError, ValidationError, type AuthorizationContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot, SettingDefinition } from '@comlino/core/runtime'
import { validateSchema } from '@comlino/service/validation'
import { SettingEntity } from './entity.js'

/** Resolved setting with source and secret metadata. */
export interface SettingView {
  key: string
  type: string
  labelKey: string
  scope: string
  value: unknown
  source: 'user' | 'tenant' | 'application' | 'definition'
  secret: boolean
}

/**
 * Settings resolve in the order user > tenant > application > definition
 * default. Security-floor definitions cannot be weakened by lower scopes.
 */
export class SettingsService {
  constructor(
    private readonly options: {
      applicationId: string
      realm: 'admin' | 'portal' | 'standalone'
      db: DatabaseService
      snapshot: ContributionSnapshot
    }
  ) {
  }

  /** List declared settings definitions. */
  definitions(): ReadonlyArray<SettingDefinition> {
    return this.options.snapshot.settings
  }

  /** Resolve settings across user/tenant/application/default scopes. */
  async list(input: { tenantId?: string; userId?: string; locale?: string } = {}): Promise<SettingView[]> {
    const definitions = this.definitions()
    const scopes = ['app', input.tenantId ? `tenant:${input.tenantId}` : undefined, input.userId ? `user:${input.userId}` : undefined].filter(
      (scope): scope is string => !!scope
    )
    const rows = await this.options.db.withEntityManager((em) =>
      em.find(SettingEntity, {
        applicationId: this.options.applicationId,
        scopeKey: { $in: scopes }
      } as never)
    )
    const byKey = new Map<string, SettingEntity>()
    const rank = { app: 0, [`tenant:${input.tenantId}`]: 1, [`user:${input.userId}`]: 2 } as Record<string, number>
    for (const row of rows) {
      const current = byKey.get(row.key)
      if (!current || (rank[row.scopeKey] ?? 0) >= (rank[current.scopeKey] ?? 0)) byKey.set(row.key, row)
    }
    return definitions.map((definition) => {
      const key = `${definition.namespace}.${definition.key}`
      const row = byKey.get(key)
      return {
        key,
        type: definition.type,
        labelKey: definition.labelKey,
        scope: row?.scopeKey ?? 'app',
        value: row?.valueJson ?? definition.defaultValue,
        source: row ? (row.scopeKey === `user:${input.userId}` ? 'user' : row.scopeKey === `tenant:${input.tenantId}` ? 'tenant' : 'application') : 'definition',
        secret: definition.secret ?? false
      }
    })
  }

  /** Read one resolved setting value. */
  async get(key: string, input: { tenantId?: string; userId?: string } = {}): Promise<unknown> {
    const view = (await this.list(input)).find((entry) => entry.key === key)
    return view?.value
  }

  /** Validate and persist a setting at one scope. */
  async set(input: {
    key: string
    scopeKey: 'app' | 'tenant' | 'user'
    tenantId?: string
    userId?: string
    value: unknown
    actor: AuthorizationContext
  }): Promise<void> {
    const definition = this.definition(input.key)
    if (!definition) throw new ValidationError([{ field: 'key', code: 'UNKNOWN', message: 'unknown setting' }], CommonCodes.INVALID_ARGUMENT)
    if (definition.securityFloor && input.scopeKey !== 'app') {
      throw new ConflictError(undefined, { reason: 'security floor cannot be overridden' })
    }
    if (definition.secret) {
      throw new ConflictError(undefined, { reason: 'secret settings require the secret service' })
    }
    const expectedType = definition.type
    if (expectedType === 'number' && typeof input.value !== 'number') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'number required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expectedType === 'boolean' && typeof input.value !== 'boolean') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'boolean required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expectedType === 'string' && typeof input.value !== 'string') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'string required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expectedType === 'json' && (input.value === undefined || typeof input.value !== 'object')) {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'JSON value required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (definition.validator && input.value !== undefined) {
      const result = validateSchema(definition.validator, input.value, 'value')
      if (!result.valid) throw new ValidationError(result.details ?? [], CommonCodes.VALIDATION_FAILED)
    }
    const scopeKey =
      input.scopeKey === 'app'
        ? 'app'
        : input.scopeKey === 'tenant'
          ? `tenant:${input.tenantId}`
          : `user:${input.userId}`
    if (input.scopeKey !== 'app' && (scopeKey.endsWith('undefined') || !input.tenantId && !input.userId)) {
      throw new ValidationError([{ field: 'scope', code: 'REQUIRED', message: 'scope id required' }], CommonCodes.INVALID_ARGUMENT)
    }
    await this.options.db.withEntityManager(async (em) => {
      const existing = await em.findOne(SettingEntity, {
        applicationId: this.options.applicationId,
        scopeKey,
        key: input.key
      } as never)
      if (existing) {
        existing.valueJson = input.value
        existing.version++
        existing.updatedBy = input.actor.principal.id
      } else {
        em.persist(
          em.create(SettingEntity, {
            applicationId: this.options.applicationId,
            realm: this.options.realm,
            scopeKey,
            key: input.key,
            valueJson: input.value,
            version: 1,
            updatedBy: input.actor.principal.id
          } as never)
        )
      }
      await em.flush()
    })
  }

  private definition(key: string): SettingDefinition | undefined {
    return this.definitions().find((definition) => `${definition.namespace}.${definition.key}` === key)
  }
}
