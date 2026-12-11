import { adminCapabilities, adminContributionSource, createAdminComponents } from './component.js'
/**
 * Admin preset composition.
 *
 * Combines the Admin-realm Console domains, controlled operations services,
 * native Pactor web routes and the declared HTTP adapter. Admin and Portal are
 * separate processes and identity domains; this preset never calls Portal HTTP.
 */
import { adminRealmEntities } from './entities.js'
import type { ComlinoComponentDefinition, ResourceCatalogDeclaration } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpComponentOptions } from '@comlino/service'
import { webComponent, type WebComponentOptions } from '@comlino/web'
import {
  consoleEntities,
  resolveConsoleCapabilities,
  type ConsoleCapabilities,
  type ConsoleComponentOptions,
  type ResolvedConsoleCapabilities
} from '@comlino/console'
import { createAdminOperationsComponents, ADMIN_OPERATION_ENTITIES } from './operations.js'

/** Options for the Admin preset. */
export interface AdminPresetOptions {
  /** Stable application id; must match config.application.id. */
  applicationId: string
  /** Start the HTTP listener; tests usually pass false. */
  listen?: boolean
  /** Optional OpenAPI/docs routes. */
  docs?: HttpComponentOptions['docs']
  /** Enable multipart upload parsing; defaults to true. */
  multipart?: boolean
  /** Optional CSRF verifier for cookie-authenticated requests. */
  csrf?: HttpComponentOptions['csrf']
  /** HTTP request body limit in bytes. */
  bodyLimit?: number
  /**
   * Serve a built client bundle from the same process (production static host
   * with SPA fallback). Mirrors the Portal preset so an Admin realm can host its
   * own Pactor SPA without a second listener.
   */
  static?: HttpComponentOptions['static']
  /** Extra read-only asset mounts beyond packed modules. */
  assets?: HttpComponentOptions['assets']
  /**
   * Development-only connect middleware on the same listener, used to attach the
   * Vite dev server so the admin frontend and API share one port.
   */
  middleware?: HttpComponentOptions['middleware']
  /** Optional Content-Security-Policy header. */
  csp?: HttpComponentOptions['csp']
  /** Additional scope restriction for both API and page authorization. */
  scopePolicy?: HttpComponentOptions['scopePolicy']
  /** Override the tenant owner initializer for shared tenant services. */
  tenantInitializer?: ConsoleComponentOptions['tenantInitializer']
  /** Optional Console modules; workspace and project are Portal-only. */
  capabilities?: ConsoleCapabilities
  /** Module id -> artifact digest, from the loaded deployment; see the web gate. */
  moduleDigests?: WebComponentOptions['moduleDigests']
  /** Package resource catalog declarations loaded at startup. */
  resourceCatalogs?: ReadonlyArray<ResourceCatalogDeclaration>
}

/** Components, entities and contributions produced by the Admin preset. */
export interface AdminPreset {
  components: ComlinoComponentDefinition[]
  entities: Function[]
  source: ReturnType<typeof adminContributionSource>
}

/** Console services that must be ready before HTTP starts. */
function requiredServices(capabilities: ResolvedConsoleCapabilities): string[] {
  const services = [
    'identity',
    'iam',
    'tenants',
    'navigation',
    'dictionaries',
    'settings',
    'audit',
  ]
  if (capabilities.tenantProfile) services.push('tenantProfiles')
  return services
}

/**
 * Admin preset: operational identity domain plus read/controlled access to
 * Portal business data through shared Console domain services. It never calls
 * the Portal HTTP service and never shares tokens/keys with Portal.
 */
export function createAdminPreset(options: AdminPresetOptions): AdminPreset {
  const consoleComponents = createAdminComponents({
    applicationId: options.applicationId,
    tenantInitializer: options.tenantInitializer,
    ...(options.scopePolicy ? { scopePolicy: options.scopePolicy } : {}),
    capabilities: options.capabilities
  })
  const capabilities = adminCapabilities(options.capabilities)
  const resolved = resolveConsoleCapabilities(capabilities)
  return {
    components: [
      ...consoleComponents,
      ...createAdminOperationsComponents({ applicationId: options.applicationId }),
      apiComponent(),
      webComponent(
        { ...(options.moduleDigests !== undefined ? { moduleDigests: options.moduleDigests } : {}),
          ...(options.scopePolicy !== undefined ? { scopePolicy: options.scopePolicy } : {}) }
      ),
      httpComponent({
        listen: options.listen,
        docs: options.docs,
        multipart: options.multipart ?? true,
        csrf: options.csrf,
        bodyLimit: options.bodyLimit,
        ...(options.static !== undefined ? { static: options.static } : {}),
        ...(options.assets !== undefined ? { assets: options.assets } : {}),
        ...(options.middleware !== undefined ? { middleware: options.middleware } : {}),
        ...(options.csp !== undefined ? { csp: options.csp } : {}),
        ...(options.scopePolicy !== undefined ? { scopePolicy: options.scopePolicy } : {}),
        after: ['web', 'adminEndpoints', ...requiredServices(resolved), 'operations'],
        authorizationService: 'iam',
        authService: 'identity',
        auditService: 'audit'
      })
    ],
    entities: [...consoleEntities('admin', adminRealmEntities, capabilities), ...ADMIN_OPERATION_ENTITIES],
    source: adminContributionSource(capabilities, options.resourceCatalogs)
  }
}

export * from './operations.js'
export { seedAdminSuperRole, AdminOperationsService } from './operations.js'

export * from './bootstrap.js'

export * from './entities.js'

export * from './component.js'
