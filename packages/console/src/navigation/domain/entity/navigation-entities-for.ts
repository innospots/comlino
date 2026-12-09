/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */

import { AdminNavigationEntity } from './admin-navigation.entity.js'
import { PortalNavigationEntity } from './portal-navigation.entity.js'

/** Select navigation entities for one realm. */
export function navigationEntitiesFor(realm: 'admin' | 'portal'): Array<typeof AdminNavigationEntity | typeof PortalNavigationEntity> {
  return realm === 'admin' ? [AdminNavigationEntity] : [PortalNavigationEntity]
}
