/**
 * Settings resolution and validation.
 *
 * Values resolve user > tenant > application > definition default. Security-floor
 * definitions cannot be weakened by lower scopes; secret values require the secret
 * service rather than plaintext settings.
 */
import {
  AuthorizationError,
  CommonCodes,
  ConflictError,
  ValidationError,
  type AuthorizationContext
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot, SettingDefinition } from '@comlino/core/runtime'
import { validateSchema } from '@comlino/service/validation'
import { SettingEntity } from '../domain/entity/settings.entity.js'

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
        realm: this.options.realm,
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
    if (input.scopeKey !== 'app' && input.scopeKey !== 'tenant' && input.scopeKey !== 'user') {
      throw new ValidationError([{ field: 'scope', code: 'INVALID', message: 'invalid setting scope' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (input.scopeKey === 'tenant' && !input.tenantId) {
      throw new ValidationError([{ field: 'tenantId', code: 'REQUIRED', message: 'tenantId is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    if (input.scopeKey === 'user' && !input.userId) {
      throw new ValidationError([{ field: 'userId', code: 'REQUIRED', message: 'userId is required' }], CommonCodes.INVALID_ARGUMENT)
    }
    const definition = this.definition(input.key)
    if (!definition) throw new ValidationError([{ field: 'key', code: 'UNKNOWN', message: 'unknown setting' }], CommonCodes.INVALID_ARGUMENT)

    // Scope escalation guard. `system.setting:update` is a tenant-scoped resource,
    // so the caller administers one tenant. Writing `app` would change the value
    // every other tenant inherits, and a `tenant:` key must be the caller's own.
    const callerScope = input.actor.scope.type
    const tenantId = 'tenantId' in input.actor.scope ? input.actor.scope.tenantId : undefined

    if (input.scopeKey === 'app') {
      // Application-wide values are a system/platform concern; a tenant-scoped
      // grant must not reach them.
      if (callerScope !== 'system' && callerScope !== 'platform') {
        throw new AuthorizationError(undefined, { reason: 'application scope requires a system grant' })
      }
    } else if (tenantId === undefined) {
      throw new AuthorizationError(undefined, { reason: 'setting write requires a tenant scope' })
    } else if (input.scopeKey === 'tenant' && input.tenantId !== tenantId) {
      throw new AuthorizationError(undefined, { reason: 'tenant scope must match the selected tenant' })
    } else if (input.scopeKey === 'user' && input.userId !== input.actor.principal.id) {
      // A user-scope write is only ever the caller's own preference.
      throw new AuthorizationError(undefined, { reason: 'can only write own preferences' })
    }

    if (definition.securityFloor && input.scopeKey !== 'app') {
      throw new ConflictError(undefined, { reason: 'security floor cannot be overridden' })
    }
    if (definition.secret) {
      throw new ConflictError(undefined, { reason: 'secret settings require the secret service' })
    }
    const scopeType = input.scopeKey === 'app' ? 'application' : input.scopeKey
    if (!definition.scopes.includes(scopeType)) {
      throw new ValidationError(
        [{ field: 'scope', code: 'NOT_ALLOWED', message: `scope ${scopeType} is not allowed` }],
        CommonCodes.INVALID_ARGUMENT
      )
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
    await this.options.db.withEntityManager(async (em) => {
      const existing = await em.findOne(SettingEntity, {
        applicationId: this.options.applicationId,
        realm: this.options.realm,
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
