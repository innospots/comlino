import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import { ContactRepository } from './contact/repository/contact.repository.js'
import { ContactService } from './contact/service/contact.service.js'
import { PreferenceAdminRepository } from './preference/repository/preference.admin.repository.js'
import { PreferenceRepository } from './preference/repository/preference.repository.js'
import { ProfileAdminService } from './preference/service/preference.admin.service.js'
import { PreferenceService } from './preference/service/preference.service.js'
import type { ProfileServices } from './services.js'

/**
 * Core component: owns database access and domain services for every realm.
 *
 * It publishes one service object under `profile`; portal and admin components
 * only declare `inject: ['profile']` and register their own endpoint layers.
 */
export default function component(context: Context) {
  const db = context.get('database') as DatabaseService
  const services: ProfileServices = {
    preference: new PreferenceService(new PreferenceRepository(db)),
    contact: new ContactService(new ContactRepository(db)),
    admin: new ProfileAdminService(new PreferenceAdminRepository(db))
  }
  return context.provide('profile', services)
}

component.inject = ['database']
// Declared statically so the application can order portal/admin components after
// this one; `ctx.provide()` alone is invisible to dependency sorting.
component.provide = ['profile']
