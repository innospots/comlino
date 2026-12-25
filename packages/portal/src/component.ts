import type { AuditService, DictionaryService, IamService, IdentityAuditEvent, IdentityService, NavigationService, OtpService, SettingsService, TenantService, TenantProfileService, WorkspaceService, ProjectService } from '@comlino/console'
import { consoleContributionSource, createConsoleComponents, resolveConsoleCapabilities, type ConsoleCapabilities, type ConsoleComponentOptions } from '@comlino/console'
import type { ConfigService } from '@comlino/core/config'
import type { ComlinoComponentDefinition, ContributionSnapshot, ResourceCatalogDeclaration } from '@comlino/core/runtime'
import type { DatabaseService } from '@comlino/core/database'
import type { SecurityService } from '@comlino/core/security'
import type { ApiRegistry } from '@comlino/service'
import { cookiePolicyFromConfig } from '@comlino/service/context'
import { portalRealmEntities } from './entities.js'
import { registerAuditEndpoints } from './audit/endpoint/register-audit-endpoints.js'
import { registerDictionaryEndpoints } from './dictionary/endpoint/register-dictionary-endpoints.js'
import { registerIamEndpoints } from './iam/endpoint/register-iam-endpoints.js'
import { registerIdentityEndpoints } from './identity/endpoint/register-identity-endpoints.js'
import { PortalContactBindingService } from './identity/service/portal-contact-binding.service.js'
import { PortalPasswordResetService } from './identity/service/portal-password-reset.service.js'
import { PortalRegistrationService } from './identity/service/portal-registration.service.js'
import { registerNavigationEndpoints } from './navigation/endpoint/register-navigation-endpoints.js'
import { registerProjectEndpoints } from './project/endpoint/register-project-endpoints.js'
import { registerSettingsEndpoints } from './settings/endpoint/register-settings-endpoints.js'
import { registerTenantEndpoints } from './tenant/endpoint/register-tenant-endpoints.js'
import { registerWorkspaceEndpoints } from './workspace/endpoint/register-workspace-endpoints.js'
import { registerTenantProfileEndpoints } from './tenant/endpoint/register-tenant-profile-endpoints.js'
import { PORTAL_RESOURCES, PORTAL_RESOURCE_CATALOG } from './resources.js'

export function portalContributionSource(
  capabilities?: ConsoleCapabilities,
  resourceCatalogs: ReadonlyArray<ResourceCatalogDeclaration> = [PORTAL_RESOURCE_CATALOG]
) {
  return consoleContributionSource('portal', PORTAL_RESOURCES, capabilities, resourceCatalogs)
}

export function createPortalComponents(options: Omit<ConsoleComponentOptions, 'realm' | 'entities' | 'resourceAliases'>): ComlinoComponentDefinition[] {
  const caps = resolveConsoleCapabilities(options.capabilities)
  const domains = createConsoleComponents({
    ...options,
    realm: 'portal',
    entities: portalRealmEntities
  })
  const endpoints: ComlinoComponentDefinition = {
    id: 'portal.endpoints',
    provides: ['portalEndpoints'],
    inject: [
      'api', 'config', 'contributions', 'database', 'security', 'audit', 'dictionaries', 'iam', 'identity', 'identityOtp', 'navigation', 'settings', 'tenants',
      ...(caps.tenantProfile ? ['tenantProfiles'] : []),
      ...(caps.workspace ? ['workspaces'] : []),
      ...(caps.project ? ['projects'] : [])
    ],
    apply(ctx) {
      const api = ctx.get('api') as ApiRegistry
      const snapshot = options.snapshot ?? ctx.get('contributions') as ContributionSnapshot
      const config = ctx.get('config') as ConfigService
      const cookie = cookiePolicyFromConfig(config.config.security?.cookie)
      const db = ctx.get('database') as DatabaseService
      const identity = ctx.get('identity') as IdentityService
      const otp = ctx.get('identityOtp') as OtpService
      const security = ctx.get('security') as SecurityService
      const audit = ctx.get('audit') as AuditService
      const iam = ctx.get('iam') as IamService
      const tenants = ctx.get('tenants') as TenantService
      const verificationEnabled = config.config.security?.otp?.enabled === true
      const onAudit = async (event: IdentityAuditEvent): Promise<void> => {
        await audit.record({
          actorId: event.actorId ?? event.userId ?? 'anonymous',
          action: event.action,
          resource: 'identity.auth',
          ...(event.targetId !== undefined ? { targetId: event.targetId } : {}),
          scopeKey: 'system',
          code: event.code,
          success: event.success
        })
      }
      const passwordReset = new PortalPasswordResetService({
        applicationId: options.applicationId,
        db,
        otp,
        passwords: security.passwords,
        onAudit
      })
      const contactBinding = new PortalContactBindingService({
        applicationId: options.applicationId,
        db,
        otp,
        verificationEnabled,
        onAudit
      })
      const registration = new PortalRegistrationService({
        applicationId: options.applicationId,
        db,
        identity,
        otp,
        verificationEnabled,
        onAudit
      })
      registerAuditEndpoints(api, audit)
      registerDictionaryEndpoints(api, ctx.get('dictionaries') as DictionaryService)
      registerIamEndpoints(api, iam, snapshot.resources, snapshot.resourceCatalogs)
      registerIdentityEndpoints(api, identity, {
        iam,
        cookie,
        tenants,
        db,
        passwordReset,
        contactBinding,
        registration
      })
      registerNavigationEndpoints(api, ctx.get('navigation') as NavigationService, iam)
      registerSettingsEndpoints(api, ctx.get('settings') as SettingsService)
      registerTenantEndpoints(api, tenants, security, { allowCreate: caps.tenantMode === 'multi' })
      if (caps.tenantProfile) registerTenantProfileEndpoints(api, ctx.get('tenantProfiles') as TenantProfileService)
      if (caps.workspace) registerWorkspaceEndpoints(api, ctx.get('workspaces') as WorkspaceService)
      if (caps.project) registerProjectEndpoints(api, ctx.get('projects') as ProjectService)
      return ctx.provide('portalEndpoints', true)
    }
  }
  return [...domains, endpoints]
}
