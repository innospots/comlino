/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */
import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

@Entity({ abstract: true })
/** Shared navigation columns for realm-specific tables. */
export abstract class NavigationBase extends AdminEntity {
  @Property({ type: 'string', length: 32, nullable: true })
  parentId?: string

  @Property({ type: 'string', length: 128 })
  code!: string

  @Property({ type: 'string', length: 128 })
  labelKey!: string

  @Property({ type: 'string', length: 128, nullable: true })
  labelOverride?: string

  @Property({ type: 'string', length: 64, nullable: true })
  icon?: string

  @Property({ type: 'string', length: 256, nullable: true })
  path?: string

  @Property({ type: 'string', length: 128, nullable: true })
  pageId?: string

  @Property({ type: 'string', length: 256, nullable: true })
  @Index()
  resourceKey?: string

  @Property({ type: 'integer' })
  sortOrder = 0

  @Property({ type: 'boolean' })
  enabled = true

  @Property({ type: 'boolean' })
  system = true
}

@Entity({ tableName: 'adm_navigation' })
@Unique({ properties: ['applicationId', 'code'] })
/** Admin navigation table. */
export class AdminNavigationEntity extends NavigationBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  navigationId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'nav'
  }

}

@Entity({ tableName: 'ptl_navigation' })
@Unique({ properties: ['applicationId', 'code'] })
/** Portal navigation table. */
export class PortalNavigationEntity extends NavigationBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  navigationId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'nav'
  }

}

/** Select navigation entities for one realm. */
export function navigationEntitiesFor(realm: 'admin' | 'portal'): Array<typeof AdminNavigationEntity | typeof PortalNavigationEntity> {
  return realm === 'admin' ? [AdminNavigationEntity] : [PortalNavigationEntity]
}

/** All navigation entities for schema registration. */
export const ALL_NAVIGATION_ENTITIES = [AdminNavigationEntity, PortalNavigationEntity]
