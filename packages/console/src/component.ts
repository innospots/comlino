/**
 * Cordis components for the shared Console domains.
 *
 * Each component owns one service and registers its declared HTTP endpoints through
 * ApiRegistry. Components are composed by Admin/Portal presets; services never
 * import Fastify or the HTTP adapter directly.
 */
import type { Context } from 'cordis'
import type { ComlinoComponentDefinition, ContributionSnapshot } from '@comlino/core/runtime'
import type { DatabaseService } from '@comlino/core/database'
import type { ConfigService } from '@comlino/core/config'
import type { SecurityService } from '@comlino/core/security'
import type { StorageService } from '@comlino/core/storage'
import { ApiRegistry } from '@comlino/service'
import { AuditService } from './audit/service/audit.service.js'
import { DictionaryService } from './dictionary/service/dictionary.service.js'
import { FileService } from './file/service/file.service.js'
import { FileRepository } from './file/repository/file.repository.js'
import { IamService } from './iam/service/iam.service.js'
import { iamEntitiesFor } from './iam/domain/entity/index.js'
import { identityEntitiesFor } from './identity/domain/entity/index.js'
import { IdentityService } from './identity/service/identity.service.js'
import { NavigationService } from './navigation/service/navigation.service.js'
import { OrganizationService } from './organization/service/organization.service.js'
import { OrganizationRepository } from './organization/repository/organization.repository.js'
import { ProjectService } from './project/service/project.service.js'
import { ProjectRepository } from './project/repository/project.repository.js'
import { ResourceService } from './resource/service/resource.service.js'
import { SettingsService } from './settings/service/settings.service.js'
import { SettingRepository } from './settings/repository/setting.repository.js'
import { TenantService, type TenantInitializer } from './tenant/service/tenant.service.js'
import type { TenantType } from './tenant/domain/entity/index.js'
import { TenantProfileService } from './tenant/service/tenant-profile.service.js'
import { createOwnerInitializer } from './tenant/service/tenant.initializer.js'
import { resolveConsoleCapabilities, type ConsoleCapabilities } from './capabilities.js'
import { WorkspaceService } from './workspace/service/workspace.service.js'
import { WorkspaceRepository } from './workspace/repository/workspace.repository.js'
import { registerAuditEndpoints } from './audit/endpoint/register-audit-endpoints.js'
import { registerDictionaryEndpoints } from './dictionary/endpoint/register-dictionary-endpoints.js'
import { registerFileEndpoints } from './file/endpoint/register-file-endpoints.js'
import { registerIamEndpoints } from './iam/endpoint/register-iam-endpoints.js'
import { registerIdentityEndpoints } from './identity/endpoint/register-identity-endpoints.js'
import { registerNavigationEndpoints } from './navigation/endpoint/register-navigation-endpoints.js'
import { registerOrganizationEndpoints } from './organization/endpoint/register-organization-endpoints.js'
import { registerProjectEndpoints } from './project/endpoint/register-project-endpoints.js'
import { registerResourceEndpoints } from './resource/endpoint/register-resource-endpoints.js'
import { registerSettingsEndpoints } from './settings/endpoint/register-settings-endpoints.js'
import { registerTenantEndpoints } from './tenant/endpoint/register-tenant-endpoints.js'
import { registerTenantProfileEndpoints } from './tenant/endpoint/register-tenant-profile-endpoints.js'
import { registerWorkspaceEndpoints } from './workspace/endpoint/register-workspace-endpoints.js'

declare module 'cordis' {
  interface Context {
    identity: IdentityService
    iam: IamService
    tenants: TenantService
    resources: ResourceService
    navigation: NavigationService
    dictionaries: DictionaryService
    settings: SettingsService
    organizations: OrganizationService
    workspaces: WorkspaceService
    projects: ProjectService
    tenantProfiles: TenantProfileService
    audit: AuditService
    files: FileService
  }
}

/** Options used to assemble Console domain components. */
export interface ConsoleComponentOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  snapshot?: ContributionSnapshot
  tenantInitializer?: TenantInitializer
  /** Optional modules and tenant provisioning mode. */
  capabilities?: ConsoleCapabilities
  /** Fixed tenant settings for single mode. */
  tenant?: { code?: string; name?: string; type?: TenantType }
}

const organizationComponent: ComlinoComponentDefinition = {
  id: 'console.organizations',
  provides: ['organizations'],
  inject: ['database', 'api'],
  apply(ctx) {
    const organizations = new OrganizationService(new OrganizationRepository(getDb(ctx)), {
      // Membership is validated by the tenant service, which also rejects a
      // disabled tenant; passing both ids keeps the check explicit.
      isActiveTenantMember: async (userId, tenantId) =>
        (await (ctx.get('tenants') as TenantService).findActiveMembership(userId, tenantId)) !== undefined
    })
    registerOrganizationEndpoints(getApi(ctx), organizations)
    return ctx.provide('organizations', organizations)
  }
}

const workspaceComponent: ComlinoComponentDefinition = {
  id: 'console.workspaces',
  provides: ['workspaces'],
  inject: ['database', 'api'],
  apply(ctx) {
    const workspaces = new WorkspaceService(new WorkspaceRepository(getDb(ctx)))
    registerWorkspaceEndpoints(getApi(ctx), workspaces)
    return ctx.provide('workspaces', workspaces)
  }
}

const projectComponent: ComlinoComponentDefinition = {
  id: 'console.projects',
  provides: ['projects'],
  inject: ['database', 'api'],
  apply(ctx) {
    const projects = new ProjectService(new ProjectRepository(getDb(ctx)))
    registerProjectEndpoints(getApi(ctx), projects)
    return ctx.provide('projects', projects)
  }
}

function getDb(ctx: Context): DatabaseService {
  return ctx.get('database') as DatabaseService
}

function getApi(ctx: Context): ApiRegistry {
  return ctx.get('api') as ApiRegistry
}

function getSnapshot(ctx: Context, fallback?: ContributionSnapshot): ContributionSnapshot {
  const snapshot = fallback ?? (ctx.get('contributions') as ContributionSnapshot | undefined)
  if (!snapshot) throw new Error('Console requires a frozen contribution snapshot')
  return snapshot
}

/**
 * Console components shared by Admin and Portal presets. Each domain owns its
 * entities and service; routing is registered through the declared API
 * registry, never through Fastify directly.
 */
export function createConsoleComponents(options: ConsoleComponentOptions): ComlinoComponentDefinition[] {
  const capabilities = resolveConsoleCapabilities(options.capabilities)
  const components: ComlinoComponentDefinition[] = [
    {
      id: 'console.audit',
      provides: ['audit'],
      inject: ['database', 'api'],
      apply(ctx) {
        const audit = new AuditService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx)
        })
        registerAuditEndpoints(getApi(ctx), audit)
        return ctx.provide('audit', audit)
      }
    },
    {
      id: 'console.tenants',
      provides: ['tenants'],
      inject: ['database', 'security', 'contributions', 'api'],
      apply(ctx) {
        const snapshot = getSnapshot(ctx, options.snapshot)
        const tenants = new TenantService({
          applicationId: options.applicationId,
          db: getDb(ctx),
          initializer: options.tenantInitializer ?? createOwnerInitializer(snapshot, options.applicationId),
          onAuthorizationChanged: () => (ctx.get('iam') as IamService | undefined)?.invalidate()
        })
        registerTenantEndpoints(getApi(ctx), tenants, ctx.get('security') as SecurityService, {
          allowCreate: options.realm === 'portal' && capabilities.tenantMode === 'multi',
          listAllForOperator: options.realm === 'admin'
        })
        return ctx.provide('tenants', tenants)
      }
    },
    {
      id: 'console.iam',
      provides: ['iam'],
      inject: ['database', 'tenants', 'api'],
      apply(ctx) {
        const tenants = ctx.get('tenants') as TenantService
        const iam = new IamService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx),
          entities: iamEntitiesFor(options.realm),
          membership: { findActive: (userId, tenantId) => tenants.findActiveMembership(userId, tenantId) }
        })
        registerIamEndpoints(getApi(ctx), iam)
        return ctx.provide('iam', iam)
      }
    },
    {
      id: 'console.identity',
      provides: ['identity'],
      inject: [
        'config',
        'database',
        'security',
        'audit',
        'tenants',
        'iam',
        'api',
        ...(capabilities.tenantProfile ? ['tenantProfiles'] : [])
      ],
      apply(ctx) {
        const audit = ctx.get('audit') as AuditService
        const security = ctx.get('security') as SecurityService
        const tenants = ctx.get('tenants') as TenantService
        const config = ctx.get('config') as ConfigService
        const identity = new IdentityService(
          {
            applicationId: options.applicationId,
            realm: options.realm,
            entities: identityEntitiesFor(options.realm),
            passwords: security.passwords,
            tokens: security.tokens,
            onUserReady: async (user) => {
              const provisioned = await tenants.provisionUser({
                userId: user.id,
                displayName: user.displayName,
                mode: capabilities.tenantMode,
                fixed: options.tenant
              })
              const profileMode = capabilities.tenantMode === 'personal' || capabilities.tenantMode === 'single'
              if (capabilities.tenantProfile && profileMode && provisioned.tenantId) {
                const profiles = ctx.get('tenantProfiles') as
                  | { ensure(tenantId: string, input: { displayName?: string }): Promise<unknown> }
                  | undefined
                await profiles?.ensure(provisioned.tenantId, { displayName: user.displayName })
              }
            },
            onAudit: async (event) => {
              if (event.action === 'LOGIN' || event.action === 'LOGIN_FAILED' || event.action === 'LOGOUT') {
                await audit.recordLogin({
                  userId: event.userId,
                  username: event.username,
                  success: event.success,
                  code: event.code,
                  ip: event.ip,
                  userAgent: event.userAgent
                })
              } else {
                await audit.record({
                  actorId: event.userId ?? 'anonymous',
                  action: event.action,
                  resource: 'identity.auth',
                  scopeKey: 'system',
                  code: event.code,
                  success: event.success
                })
              }
            }
          },
          getDb(ctx)
        )
        registerIdentityEndpoints(getApi(ctx), identity, {
          // `/api/auth/me` reports the caller's effective resources from the same
          // authorization engine every request uses, so a client never has to
          // guess its grants from menu visibility.
          iam: ctx.get('iam') as IamService,
          // The scope-switch route proves membership and the
          // workspace/project chain before rewriting the selection cookies.
          tenants,
          db: getDb(ctx),
          cookie: cookieOptions(config)
        })
        return ctx.provide('identity', identity)
      }
    },
    {
      id: 'console.resources',
      provides: ['resources'],
      inject: ['database', 'contributions', 'iam', 'api'],
      async apply(ctx) {
        const resources = new ResourceService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx),
          snapshot: getSnapshot(ctx, options.snapshot),
          onSynced: () => (ctx.get('iam') as IamService).invalidate()
        })
        await resources.sync()
        registerResourceEndpoints(getApi(ctx), resources)
        return ctx.provide('resources', resources)
      }
    },
    {
      id: 'console.navigation',
      provides: ['navigation'],
      inject: ['database', 'contributions', 'iam', 'api'],
      async apply(ctx) {
        const navigation = new NavigationService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx),
          snapshot: getSnapshot(ctx, options.snapshot)
        })
        await navigation.sync()
        registerNavigationEndpoints(getApi(ctx), navigation, ctx.get('iam') as IamService)
        return ctx.provide('navigation', navigation)
      }
    },
    {
      id: 'console.dictionaries',
      provides: ['dictionaries'],
      inject: ['database', 'contributions', 'api'],
      async apply(ctx) {
        const dictionaries = new DictionaryService({
          applicationId: options.applicationId,
          db: getDb(ctx),
          snapshot: getSnapshot(ctx, options.snapshot)
        })
        await dictionaries.sync()
        registerDictionaryEndpoints(getApi(ctx), dictionaries)
        return ctx.provide('dictionaries', dictionaries)
      }
    },
    {
      id: 'console.settings',
      provides: ['settings'],
      inject: ['database', 'contributions', 'api'],
      apply(ctx) {
        const settings = new SettingsService({
          applicationId: options.applicationId,
          realm: options.realm,
          repository: new SettingRepository(getDb(ctx), {
            applicationId: options.applicationId,
            realm: options.realm
          }),
          snapshot: getSnapshot(ctx, options.snapshot)
        })
        registerSettingsEndpoints(getApi(ctx), settings)
        return ctx.provide('settings', settings)
      }
    },
    {
      id: 'console.files',
      provides: ['files'],
      inject: ['database', 'storage', 'settings', 'api'],
      apply(ctx) {
        const settings = ctx.get('settings') as SettingsService
        const files = new FileService({
          applicationId: options.applicationId,
          realm: options.realm,
          storage: ctx.get('storage') as StorageService,
          repository: new FileRepository(getDb(ctx), {
            applicationId: options.applicationId,
            realm: options.realm
          }),
          maxBytes: async () => {
            const value = await settings.get('console.file.maxBytes')
            return typeof value === 'number' ? value : 512 * 1024 * 1024
          }
        })
        registerFileEndpoints(getApi(ctx), files)
        return ctx.provide('files', files)
      }
    }
  ]

  if (capabilities.tenantProfile) {
    components.push({
      id: 'console.tenant-profile',
      provides: ['tenantProfiles'],
      inject: ['database', 'api'],
      apply(ctx) {
        const profiles = new TenantProfileService({ applicationId: options.applicationId, db: getDb(ctx) })
        registerTenantProfileEndpoints(getApi(ctx), profiles)
        return ctx.provide('tenantProfiles', profiles)
      }
    })
  }
  if (capabilities.organization) components.push(organizationComponent)
  if (capabilities.workspace) components.push(workspaceComponent)
  if (capabilities.project) components.push(projectComponent)
  return components
}

/**
 * Cookie policy for the selected-scope cookies.
 *
 * Mirrors `security.cookie` so a scope cookie is exactly as protected as the
 * session cookie: `Secure` in production, the same `SameSite`.
 */
function cookieOptions(config: ConfigService): { secure: boolean; sameSite: 'lax' | 'strict' | 'none' } {
  const cookie = config.config.security?.cookie
  return { secure: cookie?.secure ?? false, sameSite: cookie?.sameSite ?? 'lax' }
}
