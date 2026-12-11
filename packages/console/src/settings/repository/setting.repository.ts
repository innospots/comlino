import type { DatabaseService } from '@comlino/core/database'
import type { FilterQuery } from '@mikro-orm/core'
import { SettingEntity } from '../domain/entity/settings.entity.js'

/** The three scope keys one resolution reads, highest precedence last. */
export interface SettingScopeKeys {
  app: string
  tenant?: string
  user?: string
}

/**
 * Setting override persistence.
 *
 * Rows are keyed by `scopeKey` (`app`, `tenant:<id>`, `user:<id>`), so there is no
 * single `tenantId` column to filter on: a resolution reads exactly the scopes
 * the caller is entitled to, and a write targets exactly one scope key.
 *
 * `TenantRepository` therefore does not fit; the boundary is applied by only ever
 * passing scope keys derived from the caller's authorized scope (see the service),
 * plus the application/realm filter on every statement.
 */
export class SettingRepository {
  constructor(
    private readonly db: DatabaseService,
    private readonly application: { applicationId: string; realm: 'admin' | 'portal' | 'standalone' }
  ) {}

  /**
   * All override rows in the given scopes, unordered.
   *
   * The caller resolves precedence; returning the rows together keeps that rule in
   * one place instead of splitting it across queries.
   */
  async findInScopes(scopeKeys: ReadonlyArray<string>): Promise<SettingEntity[]> {
    if (scopeKeys.length === 0) return []
    return this.db.withEntityManager((em) =>
      em.find(SettingEntity, {
        applicationId: this.application.applicationId,
        realm: this.application.realm,
        scopeKey: { $in: [...scopeKeys] }
      } as FilterQuery<SettingEntity>)
    ) as Promise<SettingEntity[]>
  }

  /** One override row, or `null`. */
  async findOne(scopeKey: string, key: string): Promise<SettingEntity | null> {
    return (await this.db.withEntityManager((em) =>
      em.findOne(SettingEntity, {
        applicationId: this.application.applicationId,
        realm: this.application.realm,
        scopeKey,
        key
      } as FilterQuery<SettingEntity>)
    )) as SettingEntity | null
  }

  /** Insert or replace one override, bumping its version. */
  async save(input: {
    scopeKey: string
    key: string
    value: unknown
    actorId: string
  }): Promise<void> {
    await this.db.withEntityManager(async (em) => {
      const row = new SettingEntity()
      const quote = (name: string) => em.getPlatform().quoteIdentifier(name)
      const table = quote('cm_setting')
      const scope = ['application_id', 'realm', 'scope_key', 'key'].map(quote).join(', ')
      const columns = ['setting_id', 'created_at', 'updated_at', 'application_id', 'realm', 'scope_key', 'key', 'value_json', 'version', 'updated_by']
      const version = quote('version')
      const update = `${quote('value_json')} = ?, ${quote('updated_by')} = ?, ${quote('updated_at')} = ?, ${version} = ${table}.${version} + 1`
      const conflict = em.getDriver().constructor.name === 'MySqlDriver'
        ? `on duplicate key update ${update}`
        : `on conflict (${scope}) do update set ${update}`
      const value = input.value == null ? null : JSON.stringify(input.value)

      await em.getConnection().execute(
        `insert into ${table} (${columns.map(quote).join(', ')}) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ${conflict}`,
        [
          row.settingId, row.createdAt, row.updatedAt, this.application.applicationId,
          this.application.realm, input.scopeKey, input.key, value, row.version, input.actorId,
          value, input.actorId, row.updatedAt
        ],
        'run',
        em.getTransactionContext()
      )
    })
  }
}
