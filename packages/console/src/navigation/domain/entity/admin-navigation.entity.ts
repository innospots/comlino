/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */

import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { NavigationBase } from './navigation.entity.js'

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
