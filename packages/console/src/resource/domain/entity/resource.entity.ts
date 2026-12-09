/**
 * Resource catalog persistence.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import type { Realm, ScopeType } from '@comlino/base'
import { BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

/** Resource catalog status. */
export type ResourceStatus = 'ACTIVE' | 'INACTIVE'

/**
 * Resource catalog. Resources are declared by code contributions, never
 * created by users; the database row is a synchronized projection used for
 * authorization and read-only management.
 */
@Entity({ tableName: 'cm_resource' })
@Unique({ properties: ['applicationId', 'realm', 'code'] })
/** Resource catalog row used by authorization and navigation. */
export class ResourceEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  resourceId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'res'
  }

  @Property({ type: 'string', length: 64 })
  @Index()
  applicationId!: string

  @Property({ type: 'string', length: 16 })
  @Index()
  realm!: Realm

  @Property({ type: 'string', length: 256 })
  code!: string

  @Property({ type: 'string', length: 256 })
  labelKey!: string

  @Property({ type: 'string', length: 16 })
  scopeType!: ScopeType

  @Property({ type: 'string', length: 128 })
  ownerExtension!: string

  @Property({ type: 'json' })
  targets: Realm[] = []

  @Property({ type: 'string', length: 16 })
  @Index()
  status: ResourceStatus = 'ACTIVE'

  @Property({ type: 'string', length: 64 })
  revision = 'initial'
}

/** All resource persistence entities. */
export const RESOURCE_ENTITIES = [ResourceEntity]
