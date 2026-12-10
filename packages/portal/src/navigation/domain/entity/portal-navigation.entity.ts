/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */

import { Entity, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'
import { NavigationBase } from '@comlino/console'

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
