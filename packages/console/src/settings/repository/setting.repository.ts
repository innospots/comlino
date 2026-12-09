import type { DatabaseService } from '@comlino/core/database'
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
      } as never)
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
      } as never)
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
      const existing = await em.findOne(SettingEntity, {
        applicationId: this.application.applicationId,
        realm: this.application.realm,
        scopeKey: input.scopeKey,
        key: input.key
      } as never)
      if (existing) {
        existing.valueJson = input.value
        existing.version++
        existing.updatedBy = input.actorId
      } else {
        em.persist(
          em.create(SettingEntity, {
            applicationId: this.application.applicationId,
            realm: this.application.realm,
            scopeKey: input.scopeKey,
            key: input.key,
            valueJson: input.value,
            version: 1,
            updatedBy: input.actorId
          } as never)
        )
      }
      await em.flush()
    })
  }
}
