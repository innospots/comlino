import type { AuditService, DictionaryService, IamService, IdentityService, NavigationService, SettingsService, TenantService, TenantProfileService } from '@comlino/console'
import { consoleContributionSource, createConsoleComponents, resolveConsoleCapabilities, type ConsoleCapabilities, type ConsoleComponentOptions } from '@comlino/console'
import type { ConfigService } from '@comlino/core/config'
import type { ComlinoComponentDefinition, ContributionSnapshot, ResourceCatalogDeclaration } from '@comlino/core/runtime'
import type { ApiRegistry } from '@comlino/service'
import { cookiePolicyFromConfig } from '@comlino/service/context'
import { adminRealmEntities } from './entities.js'
import { registerAuditEndpoints } from './audit/endpoint/register-audit-endpoints.js'
import { registerDictionaryEndpoints } from './dictionary/endpoint/register-dictionary-endpoints.js'
import { registerIamEndpoints } from './iam/endpoint/register-iam-endpoints.js'
import { registerIdentityEndpoints } from './identity/endpoint/register-identity-endpoints.js'
import { registerNavigationEndpoints } from './navigation/endpoint/register-navigation-endpoints.js'
import { registerSettingsEndpoints } from './settings/endpoint/register-settings-endpoints.js'
import { registerTenantEndpoints } from './tenant/endpoint/register-tenant-endpoints.js'
import { registerTenantProfileEndpoints } from './tenant/endpoint/register-tenant-profile-endpoints.js'
import { ADMIN_RESOURCE_ALIASES, ADMIN_RESOURCES, ADMIN_RESOURCE_CATALOG } from './resources.js'
import { AdminUserService } from './identity/service/admin-user.service.js'
import type { DatabaseService } from '@comlino/core/database'

export function adminContributionSource(
  capabilities?: ConsoleCapabilities,
  resourceCatalogs: ReadonlyArray<ResourceCatalogDeclaration> = [ADMIN_RESOURCE_CATALOG]
) {
  return consoleContributionSource('admin', ADMIN_RESOURCES, adminCapabilities(capabilities), resourceCatalogs)
}

/** Workspace and project operations belong to the tenant-facing Portal realm. */
export function adminCapabilities(capabilities?: ConsoleCapabilities): ConsoleCapabilities {
  return { ...capabilities, workspace: false, project: false }
}

export function createAdminComponents(options: Omit<ConsoleComponentOptions, 'realm' | 'entities' | 'resourceAliases'>): ComlinoComponentDefinition[] {
  const capabilities = adminCapabilities(options.capabilities)
  const caps = resolveConsoleCapabilities(capabilities)
  const domains = createConsoleComponents({
    ...options,
    capabilities,
    realm: 'admin',
    entities: adminRealmEntities,
    resourceAliases: ADMIN_RESOURCE_ALIASES
  })
  const endpoints: ComlinoComponentDefinition = {
    id: 'admin.endpoints',
    provides: ['adminEndpoints'],
    inject: [
      'api', 'config', 'contributions', 'database', 'audit', 'dictionaries', 'iam', 'identity', 'navigation', 'settings', 'tenants',
      ...(caps.tenantProfile ? ['tenantProfiles'] : []),
    ],
    apply(ctx) {
      const api = ctx.get('api') as ApiRegistry
      const snapshot = options.snapshot ?? ctx.get('contributions') as ContributionSnapshot
      const config = ctx.get('config') as ConfigService
      const cookie = cookiePolicyFromConfig(config.config.security?.cookie)
      const identity = ctx.get('identity') as IdentityService
      const iam = ctx.get('iam') as IamService
      const adminUsers = new AdminUserService({
        identity,
        iam,
        db: ctx.get('database') as DatabaseService
      })
      registerAuditEndpoints(api, ctx.get('audit') as AuditService)
      registerDictionaryEndpoints(api, ctx.get('dictionaries') as DictionaryService)
      registerIamEndpoints(api, iam, snapshot.resources, snapshot.resourceCatalogs)
      registerIdentityEndpoints(api, identity, { iam, adminUsers, cookie })
      registerNavigationEndpoints(api, ctx.get('navigation') as NavigationService, ctx.get('iam') as IamService)
      registerSettingsEndpoints(api, ctx.get('settings') as SettingsService)
      registerTenantEndpoints(api, ctx.get('tenants') as TenantService)
      if (caps.tenantProfile) registerTenantProfileEndpoints(api, ctx.get('tenantProfiles') as TenantProfileService)
      return ctx.provide('adminEndpoints', true)
    }
  }
  return [...domains, endpoints]
}
