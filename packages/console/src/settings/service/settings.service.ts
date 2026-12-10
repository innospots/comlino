/**
 * Settings resolution and validation.
 *
 * Values resolve user > tenant > application > definition default. Security-floor
 * definitions cannot be weakened by lower scopes; secret values require the secret
 * service rather than plaintext settings.
 *
 * Writes are bounded by the caller's authorized scope: `app` needs a system
 * caller, a `tenant:` write must be the caller's own tenant, and a `user:` write
 * must target the caller.
 */
import {
  AuthorizationError,
  CommonCodes,
  ConflictError,
  ValidationError,
  type AuthorizationContext
} from '@comlino/base'
import type { ContributionSnapshot, SettingDefinition } from '@comlino/core/runtime'
import { validateSchema } from '@comlino/service/validation'
import type { SettingModel } from '../domain/model/setting.model.js'
import type { SettingRepository } from '../repository/setting.repository.js'

/** Dependencies for the settings domain. */
export interface SettingsServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal' | 'standalone'
  repository: SettingRepository
  snapshot: ContributionSnapshot
}

/** Resolved settings with source and secret metadata. */
export type SettingView = SettingModel

/**
 * Settings resolve in the order user > tenant > application > definition
 * default. Security-floor definitions cannot be weakened by lower scopes.
 */
export class SettingsService {
  constructor(private readonly options: SettingsServiceOptions) {}

  /** List declared settings definitions. */
  definitions(): ReadonlyArray<SettingDefinition> {
    return this.options.snapshot.settings
  }

  /** Resolve settings across user/tenant/application/default scopes. */
  async list(input: { tenantId?: string; userId?: string; locale?: string } = {}): Promise<SettingModel[]> {
    const definitions = this.definitions()
    const appKey = 'app'
    const tenantKey = input.tenantId ? `tenant:${input.tenantId}` : undefined
    const userKey = input.userId ? `user:${input.userId}` : undefined
    // Precedence, ascending: later entries win.
    const precedence = [appKey, tenantKey, userKey].filter((key): key is string => key !== undefined)

    const rows = await this.options.repository.findInScopes(precedence)
    const byKey = new Map<string, (typeof rows)[number]>()
    const rank = new Map(precedence.map((key, index) => [key, index]))
    for (const row of rows) {
      const current = byKey.get(row.key)
      // A later scope (higher index) always wins; equal rank cannot happen because
      // the keys are distinct.
      if (!current || (rank.get(row.scopeKey) ?? 0) >= (rank.get(current.scopeKey) ?? 0)) {
        byKey.set(row.key, row)
      }
    }

    return definitions.map((definition) => {
      const key = `${definition.namespace}.${definition.key}`
      const row = byKey.get(key)
      const source: SettingModel['source'] =
        row === undefined
          ? 'definition'
          : row.scopeKey === userKey
            ? 'user'
            : row.scopeKey === tenantKey
              ? 'tenant'
              : 'application'
      return {
        key,
        type: definition.type,
        labelKey: definition.labelKey,
        scope: row?.scopeKey ?? appKey,
        value: definition.secret ? undefined : row?.valueJson ?? definition.defaultValue,
        source,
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
    this.assertScopeInput(input)
    const definition = this.definition(input.key)
    if (!definition) {
      throw new ValidationError(
        [{ field: 'key', code: 'UNKNOWN', message: 'unknown setting' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    this.assertWriteAllowed(input, definition)
    this.assertValueType(definition, input.value)

    const scopeKey =
      input.scopeKey === 'app' ? 'app' : input.scopeKey === 'tenant' ? `tenant:${input.tenantId}` : `user:${input.userId}`
    await this.options.repository.save({
      scopeKey,
      key: input.key,
      value: input.value,
      actorId: input.actor.principal.id
    })
  }

  /** Shape checks that do not need the definition. */
  private assertScopeInput(input: { scopeKey: string; tenantId?: string; userId?: string }): void {
    if (input.scopeKey !== 'app' && input.scopeKey !== 'tenant' && input.scopeKey !== 'user') {
      throw new ValidationError(
        [{ field: 'scope', code: 'INVALID', message: 'invalid setting scope' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    if (input.scopeKey === 'tenant' && !input.tenantId) {
      throw new ValidationError(
        [{ field: 'tenantId', code: 'REQUIRED', message: 'tenantId is required' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    if (input.scopeKey === 'user' && !input.userId) {
      throw new ValidationError(
        [{ field: 'userId', code: 'REQUIRED', message: 'userId is required' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
  }

  /**
   * Scope escalation guard.
   *
   * `system.setting:update` is a tenant-scoped resource, so the caller administers
   * one tenant. Writing `app` would change the value every other tenant inherits,
   * a `tenant:` key must be the caller's own, and a `user:` write is only ever the
   * caller's own preference.
   */
  private assertWriteAllowed(
    input: { scopeKey: 'app' | 'tenant' | 'user'; tenantId?: string; userId?: string; actor: AuthorizationContext },
    definition: SettingDefinition
  ): void {
    const callerScope = input.actor.scope.type
    const callerTenant = 'tenantId' in input.actor.scope ? input.actor.scope.tenantId : undefined

    if (input.scopeKey === 'app') {
      if (callerScope !== 'system' && callerScope !== 'platform') {
        throw new AuthorizationError(undefined, { reason: 'application scope requires a system grant' })
      }
    } else if (input.scopeKey === 'tenant') {
      if (callerTenant === undefined || input.tenantId !== callerTenant) {
        throw new AuthorizationError(undefined, { reason: 'tenant scope must match the selected tenant' })
      }
    } else {
      if (input.userId !== input.actor.principal.id) {
        throw new AuthorizationError(undefined, { reason: 'can only write own preferences' })
      }
      const adminSystemScope = this.options.realm === 'admin' && input.actor.realm === 'admin' && callerScope === 'system'
      if (callerTenant === undefined && !adminSystemScope) {
        throw new AuthorizationError(undefined, { reason: 'setting write requires a tenant scope' })
      }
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
  }

  /** Reject a value whose runtime type does not match the declaration. */
  private assertValueType(definition: SettingDefinition, value: unknown): void {
    const expected = definition.type
    if (expected === 'number' && typeof value !== 'number') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'number required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expected === 'boolean' && typeof value !== 'boolean') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'boolean required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expected === 'string' && typeof value !== 'string') {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'string required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (expected === 'json' && (value === undefined || typeof value !== 'object')) {
      throw new ValidationError([{ field: 'value', code: 'TYPE', message: 'JSON value required' }], CommonCodes.VALIDATION_FAILED)
    }
    if (definition.validator && value !== undefined) {
      const result = validateSchema(definition.validator, value, 'value')
      if (!result.valid) throw new ValidationError(result.details ?? [], CommonCodes.VALIDATION_FAILED)
    }
  }

  private definition(key: string): SettingDefinition | undefined {
    return this.definitions().find((definition) => `${definition.namespace}.${definition.key}` === key)
  }
}
