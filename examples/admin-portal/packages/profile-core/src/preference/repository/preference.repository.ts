import type { AuthorizationContext } from '@comlino/base'
import type { FilterQuery } from '@mikro-orm/core'
import { TenantRepository, type DatabaseService } from '@comlino/core/database'
import { PREFERENCE_READ, PREFERENCE_UPDATE } from '../domain/constants/preference.constants.js'
import { PreferenceEntity } from '../domain/entity/preference.entity.js'
import type { PreferenceModel } from '../domain/model/preference.model.js'
import type { PreferenceStore } from '../domain/store/preference.store.js'

/**
 * Portal-side persistence.
 *
 * A single repository instance can only carry one resource code, while reads
 * and writes are authorized by different resources. The thin wrapper below
 * composes a read repository and a write repository so both keep the framework's
 * mandatory tenant filter and row predicate.
 */
export class PreferenceRepository implements PreferenceStore {
  private readonly read: TenantRepository<PreferenceEntity>
  private readonly write: TenantRepository<PreferenceEntity>

  constructor(db: DatabaseService) {
    this.read = new TenantRepository(db, {
      entity: PreferenceEntity,
      resource: PREFERENCE_READ,
      idField: 'preferenceId'
    })
    this.write = new TenantRepository(db, {
      entity: PreferenceEntity,
      resource: PREFERENCE_UPDATE,
      idField: 'preferenceId',
      creatableFields: ['principalId', 'displayName', 'locale', 'timezone'],
      updatableFields: ['displayName', 'locale', 'timezone']
    })
  }

  async find(context: AuthorizationContext, principalId: string): Promise<PreferenceEntity | null> {
    return (await this.read.findOne(context, { principalId } as FilterQuery<PreferenceEntity>)) as PreferenceEntity | null
  }

  async findForUpdate(
    context: AuthorizationContext,
    principalId: string
  ): Promise<PreferenceEntity | null> {
    return (await this.write.findOne(context, { principalId } as FilterQuery<PreferenceEntity>)) as PreferenceEntity | null
  }

  async save(
    context: AuthorizationContext,
    principalId: string,
    model: PreferenceModel
  ): Promise<PreferenceEntity> {
    // The read repository authorizes PREFERENCE_READ; writes carry
    // PREFERENCE_UPDATE, so look the row up through the write repository.
    const existing = await this.findForUpdate(context, principalId)
    if (existing !== null) {
      return (await this.write.update(context, existing.preferenceId, { ...model })) as PreferenceEntity
    }
    return (await this.write.create(context, { principalId, ...model })) as PreferenceEntity
  }
}
