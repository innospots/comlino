/**
 * Navigation persistence entities.
 *
 * Realm-specific menu projection with editable overrides; menus never grant access.
 */

import { AdminNavigationEntity } from './admin-navigation.entity.js'
import { PortalNavigationEntity } from './portal-navigation.entity.js'

/** All navigation entities for schema registration. */
export const ALL_NAVIGATION_ENTITIES = [AdminNavigationEntity, PortalNavigationEntity]
