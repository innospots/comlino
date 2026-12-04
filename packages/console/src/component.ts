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
import type { SecurityService } from '@comlino/core/security'
import type { StorageService } from '@comlino/core/storage'
import { ApiRegistry } from '@comlino/service'
import { AuditService } from './audit/service.js'
import { DictionaryService } from './dictionary/service.js'
import { FileService } from './file/service.js'
import { IamService } from './iam/service.js'
import { iamEntitiesFor } from './iam/entities.js'
import { identityEntitiesFor } from './identity/entities.js'
import { IdentityService } from './identity/service.js'
import { NavigationService } from './navigation/service.js'
import { OrganizationService } from './organization/service.js'
import { ProjectService } from './project/service.js'
import { ResourceService } from './resource/service.js'
import { SettingsService } from './settings/service.js'
import { TenantService, type TenantInitializer } from './tenant/service.js'
import { createOwnerInitializer } from './tenant/initializer.js'
import { WorkspaceService } from './workspace/service.js'
import {
  registerAuditEndpoints,
  registerDictionaryEndpoints,
  registerFileEndpoints,
  registerIamEndpoints,
  registerIdentityEndpoints,
  registerNavigationEndpoints,
  registerOrganizationEndpoints,
  registerProjectEndpoints,
  registerResourceEndpoint,
  registerSettingsEndpoints,
  registerTenantEndpoints,
  registerWorkspaceEndpoints
} from './endpoints.js'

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
}

function getDb(ctx: Context): DatabaseService {
  return ctx.get('database') as DatabaseService
}

function getApi(ctx: Context): ApiRegistry {
  return ctx.get('api') as ApiRegistry
}

function getSnapshot(ctx: Context, fallback?: ContributionSnapshot): ContributionSnapshot {
  return fallback ?? (ctx.get('contributions') as ContributionSnapshot)
}

/**
 * Console components shared by Admin and Portal presets. Each domain owns its
 * entities and service; routing is registered through the declared API
 * registry, never through Fastify directly.
 */
export function createConsoleComponents(options: ConsoleComponentOptions): ComlinoComponentDefinition[] {
  return [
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
      inject: ['database', 'security', 'api'],
      apply(ctx) {
        const snapshot = getSnapshot(ctx, options.snapshot)
        const tenants = new TenantService({
          applicationId: options.applicationId,
          db: getDb(ctx),
          initializer: options.tenantInitializer ?? createOwnerInitializer(snapshot, options.applicationId)
        })
        registerTenantEndpoints(getApi(ctx), tenants, ctx.get('security') as SecurityService)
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
      inject: ['database', 'security', 'audit', 'api'],
      apply(ctx) {
        const audit = ctx.get('audit') as AuditService
        const security = ctx.get('security') as SecurityService
        const identity = new IdentityService(
          {
            applicationId: options.applicationId,
            realm: options.realm,
            entities: identityEntitiesFor(options.realm),
            passwords: security.passwords,
            tokens: security.tokens,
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
        registerIdentityEndpoints(getApi(ctx), identity)
        return ctx.provide('identity', identity)
      }
    },
    {
      id: 'console.resources',
      provides: ['resources'],
      inject: ['database', 'contributions', 'api'],
      async apply(ctx) {
        const resources = new ResourceService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx),
          snapshot: getSnapshot(ctx, options.snapshot)
        })
        await resources.sync()
        registerResourceEndpoint(getApi(ctx), resources)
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
          db: getDb(ctx),
          snapshot: getSnapshot(ctx, options.snapshot)
        })
        registerSettingsEndpoints(getApi(ctx), settings)
        return ctx.provide('settings', settings)
      }
    },
    {
      id: 'console.organizations',
      provides: ['organizations'],
      inject: ['database', 'api'],
      apply(ctx) {
        const organizations = new OrganizationService({ db: getDb(ctx) })
        registerOrganizationEndpoints(getApi(ctx), organizations)
        return ctx.provide('organizations', organizations)
      }
    },
    {
      id: 'console.workspaces',
      provides: ['workspaces'],
      inject: ['database', 'api'],
      apply(ctx) {
        const workspaces = new WorkspaceService({ db: getDb(ctx) })
        registerWorkspaceEndpoints(getApi(ctx), workspaces)
        return ctx.provide('workspaces', workspaces)
      }
    },
    {
      id: 'console.projects',
      provides: ['projects'],
      inject: ['database', 'api'],
      apply(ctx) {
        const projects = new ProjectService({ db: getDb(ctx) })
        registerProjectEndpoints(getApi(ctx), projects)
        return ctx.provide('projects', projects)
      }
    },
    {
      id: 'console.files',
      provides: ['files'],
      inject: ['database', 'storage', 'api'],
      apply(ctx) {
        const files = new FileService({
          applicationId: options.applicationId,
          realm: options.realm,
          db: getDb(ctx),
          storage: ctx.get('storage') as StorageService
        })
        registerFileEndpoints(getApi(ctx), files)
        return ctx.provide('files', files)
      }
    }
  ]
}
