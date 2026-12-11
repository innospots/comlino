/**
 * Console preset assembly.
 *
 * combines domain components, persistence entities and contribution declarations
 * for one realm. The lower-level component export is available for applications
 * that need custom HTTP/web composition.
 */
import type { Context } from 'cordis'
import type { Realm } from '@comlino/base'
import type { ContributionSource, ResourceCatalogDeclaration, ResourceDefinition } from '@comlino/core/runtime'
import type { ConsoleRealmEntities } from './component.js'
export { createOwnerInitializer } from './tenant/service/tenant.initializer.js'
import { resolveConsoleCapabilities, type ConsoleCapabilities } from './capabilities.js'
import { filterResourceCatalog } from './iam/resource-catalog.js'
import { ConsoleCodes, CONSOLE_DICTIONARIES, CONSOLE_MESSAGES, CONSOLE_NAVIGATION, CONSOLE_SETTINGS } from './contracts.js'
import { DictionaryEntity } from './dictionary/domain/entity/index.js'
import { ProjectEntity } from './project/domain/entity/project.entity.js'
import { SettingEntity } from './settings/domain/entity/settings.entity.js'
import { InvitationEntity, MembershipEntity, TenantProfileEntity, TenantRecord } from './tenant/domain/entity/index.js'
import { WORKSPACE_ENTITIES } from './workspace/domain/constant/workspace-entities.constants.js'

/** Start-phase contributions for the shared Console preset. */
export function consoleContributionSource(
  realm: Realm,
  resources: ReadonlyArray<Omit<ResourceDefinition, 'targets'>>,
  capabilities?: ConsoleCapabilities,
  resourceCatalogs?: ReadonlyArray<ResourceCatalogDeclaration>
): ContributionSource {
  const caps = resolveConsoleCapabilities(capabilities)
  const target = realm === 'standalone' ? 'portal' : realm
  return {
    extensionId: 'comlino.console',
    componentId: `console-${target}`,
    version: '0.1.0',
    targets: [target],
    contribute(registrar) {
      registrar.statusCodes(Object.values(ConsoleCodes))
      registrar.messages('console', CONSOLE_MESSAGES)
      const contributed = resources
        .filter((resource) => capabilityResource(resource.code.replace(/^admin\./, ''), caps))
        .map((resource) => ({ ...resource, targets: [target] as Realm[] }))
      for (const resourceCatalog of resourceCatalogs ?? []) {
        registrar.resourceCatalog(
          filterResourceCatalog(resourceCatalog, new Set(contributed.map((resource) => resource.code)))
        )
      }
      registrar.resources(contributed)
      registrar.settings(CONSOLE_SETTINGS)
      registrar.dictionaries(CONSOLE_DICTIONARIES)
      registrar.navigation(CONSOLE_NAVIGATION.filter((nav) => (!nav.targets || nav.targets.includes(target)) && capabilityResource(nav.code, caps)))
      const ui = target === 'admin'
        ? { moduleId: 'comlino.admin-ui', package: '@comlino/ui-admin' }
        : { moduleId: 'comlino.portal-ui', package: '@comlino/ui-portal' }
      registrar.modules([
        { id: 'comlino.shared-ui', package: '@comlino/ui-shared', targets: [target] },
        { id: ui.moduleId, package: ui.package, targets: [target] }
      ])
      registrar.pages([
        {
          id: 'console.home',
          moduleId: 'comlino.shared-ui',
          resource: 'console.home:read',
          targets: [target]
        }
      ])
    }
  }
}

/** All persistence entities required by a Console application. */
export function consoleEntities(_realm: 'admin' | 'portal', entities: ConsoleRealmEntities, capabilities?: ConsoleCapabilities): Function[] {
  const caps = resolveConsoleCapabilities(capabilities)
  const { identity, iam, audit } = entities
  return [
    identity.user,
    identity.credential,
    identity.session,
    iam.role,
    iam.roleBinding,
    iam.grant,
    TenantRecord,
    MembershipEntity,
    InvitationEntity,
    ...(caps.workspace ? WORKSPACE_ENTITIES : []),
    ...(caps.project ? [ProjectEntity] : []),
    ...(caps.tenantProfile ? [TenantProfileEntity] : []),
    audit.operation,
    audit.login,
    entities.navigation,
    DictionaryEntity,
    SettingEntity
  ]
}

function capabilityResource(code: string, capabilities: ReturnType<typeof resolveConsoleCapabilities>): boolean {
  if (code.startsWith('workspace.') && !capabilities.workspace) return false
  if (code.startsWith('project.') && !capabilities.project) return false
  if (code.startsWith('tenant.profile:') && !capabilities.tenantProfile) return false
  return true
}

/** Seed navigation and dictionaries; safe to run repeatedly. */
export async function seedConsole(ctx: Context): Promise<void> {
  const navigation = ctx.get('navigation') as { sync(): Promise<unknown> } | undefined
  if (navigation) await navigation.sync()
  const dictionaries = ctx.get('dictionaries') as { sync(): Promise<unknown> } | undefined
  if (dictionaries) await dictionaries.sync()
}
