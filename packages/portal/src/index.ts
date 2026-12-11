import { portalContributionSource, createPortalComponents } from './component.js'
/**
 * Portal preset composition.
 *
 * Assembles the Portal realm of Console, the native Pactor web layer and the
 * declared HTTP service. It is a composition helper only: config, database,
 * security, extensions and UI are supplied by the application.
 */
import { portalRealmEntities } from './entities.js'
import type { ComlinoComponentDefinition, ResourceCatalogDeclaration } from '@comlino/core/runtime'
import {
  apiComponent,
  httpComponent,
  type HttpComponentOptions
} from '@comlino/service'
import { webComponent, type WebComponentOptions } from '@comlino/web'
import {
  consoleEntities,
  resolveConsoleCapabilities,
  type ConsoleCapabilities,
  type ConsoleComponentOptions,
  type ResolvedConsoleCapabilities,
  type TenantType
} from '@comlino/console'

/** Standard Portal capability profiles. */
export type PortalProfile = 'saas' | 'single' | 'personal' | 'custom'

/** Options for the Portal preset. */
export interface PortalPresetOptions {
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
   * with SPA fallback). Packed module assets are collected automatically.
   */
  static?: HttpComponentOptions['static']
  /** Extra read-only asset mounts beyond packed modules. */
  assets?: HttpComponentOptions['assets']
  /**
   * Development-only connect middleware on the same listener, used to attach the
   * Vite dev server so the frontend and API share one port.
   */
  middleware?: HttpComponentOptions['middleware']
  /** Optional Content-Security-Policy header. */
  csp?: HttpComponentOptions['csp']
  /** Additional scope restriction for both API and page authorization. */
  scopePolicy?: HttpComponentOptions['scopePolicy']
  /** Override the tenant owner initializer. */
  tenantInitializer?: ConsoleComponentOptions['tenantInitializer']
  /** Standard capability profile; custom uses capabilities/tenant directly. */
  profile?: PortalProfile
  /** Explicit capability overrides. */
  capabilities?: ConsoleCapabilities
  /** Fixed tenant settings for single mode. */
  tenant?: { code?: string; name?: string; type?: TenantType }
  /**
   * Module id -> artifact digest, from the loaded deployment.
   *
   * The client bundle gate compares these against the bundle's manifest; without
   * them a repack at the same version would start against stale browser code.
   */
  moduleDigests?: WebComponentOptions['moduleDigests']
  /** Package resource catalog declarations loaded at startup. */
  resourceCatalogs?: ReadonlyArray<ResourceCatalogDeclaration>
}

/** Components, entities and contributions produced by the Portal preset. */
export interface PortalPreset {
  components: ComlinoComponentDefinition[]
  entities: Function[]
  source: ReturnType<typeof portalContributionSource>
}

/** Console services that must be ready before HTTP starts. */
/**
 * Resolve a named profile. Omitted profile keeps the legacy full compatibility
 * set; custom enables only optional modules explicitly supplied by the caller.
 */
function capabilitiesFor(profile: PortalProfile | undefined, overrides?: ConsoleCapabilities): ConsoleCapabilities {
  if (profile !== undefined && profile !== 'saas' && profile !== 'single' && profile !== 'personal' && profile !== 'custom') {
    throw new Error(`invalid Portal profile: ${String(profile)}`)
  }
  const base: ConsoleCapabilities =
    profile === 'personal'
      ? { tenantMode: 'personal', tenantProfile: true, workspace: false, project: false }
      : profile === 'single'
        ? { tenantMode: 'single', tenantProfile: true, workspace: true, project: false }
        : profile === 'saas'
          ? { tenantMode: 'multi', tenantProfile: true, workspace: true, project: true }
          : profile === 'custom'
            ? { tenantProfile: false, workspace: false, project: false }
            : {}
  return { ...base, ...overrides }
}

/** Services that must be ready before the HTTP listener accepts requests. */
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
  if (capabilities.workspace) services.push('workspaces')
  if (capabilities.project) services.push('projects')
  return services
}

/**
 * Build the Portal preset: self-service identity/tenant flows plus shared
 * Console domains, API registry, Pactor web and HTTP listener.
 *
 * Admin code is never imported. One Portal application owns one HTTP listener;
 * extensions are appended by the application after this preset.
 *
 * Profiles select the optional Console modules. Without a profile, Console's
 * full compatibility defaults are used.
 */
export function createPortalPreset(options: PortalPresetOptions): PortalPreset {
  const capabilities = capabilitiesFor(options.profile, options.capabilities)
  const resolved = resolveConsoleCapabilities(capabilities)
  return {
    components: [
      ...createPortalComponents({
        applicationId: options.applicationId,
        tenantInitializer: options.tenantInitializer,
        ...(options.scopePolicy ? { scopePolicy: options.scopePolicy } : {}),
        capabilities,
        tenant: options.tenant
      }),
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
        after: ['web', 'portalEndpoints', ...requiredServices(resolved)],
        authorizationService: 'iam',
        authService: 'identity',
        auditService: 'audit'
      })
    ],
    entities: consoleEntities('portal', portalRealmEntities, capabilities),
    source: portalContributionSource(capabilities, options.resourceCatalogs)
  }
}

export * from './bootstrap.js'

export * from './entities.js'

export * from './component.js'
