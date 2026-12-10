/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */

import { Entity, Index, Property } from '@mikro-orm/decorators/legacy'
import { ApplicationScopedEntity } from '@comlino/core/database'

@Entity({ abstract: true })
/** Shared navigation columns for realm-specific tables. */
export abstract class NavigationBase extends ApplicationScopedEntity {
  abstract navigationId: string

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
