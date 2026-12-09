/**
 * Console preset assembly.
 *
 * combines domain components, persistence entities and contribution declarations
 * for one realm. The lower-level component export is available for applications
 * that need custom HTTP/web composition.
 */
import type { Context } from 'cordis'
import type { Realm } from '@comlino/base'
import type { ContributionSnapshot, ContributionSource } from '@comlino/core/runtime'
import type { TenantInitializer } from './tenant/service/tenant.service.js'
export { createOwnerInitializer } from './tenant/service/tenant.initializer.js'
import { createConsoleComponents, type ConsoleComponentOptions } from './component.js'
import { resolveConsoleCapabilities, type ConsoleCapabilities } from './capabilities.js'
import { ConsoleCodes, CONSOLE_DICTIONARIES, CONSOLE_MESSAGES, CONSOLE_NAVIGATION, CONSOLE_RESOURCES, CONSOLE_SETTINGS } from './contracts.js'
import { AdminLoginLogEntity, PortalLoginLogEntity, SecurityEventEntity } from './audit/domain/entity/index.js'
import { AdminOperationLogEntity, PortalOperationLogEntity } from './audit/domain/entity/index.js'
import { DictionaryEntity, DictionaryItemEntity } from './dictionary/domain/entity/index.js'
import { FileRecord } from './file/domain/entity/file.entity.js'
import { AdminRoleBindingEntity, AdminRoleEntity, DataPolicyEntity, PermissionGrantEntity, PortalRoleBindingEntity, PortalRoleEntity } from './iam/domain/entity/index.js'
import { identityEntitiesFor } from './identity/domain/entity/index.js'
import { AdminNavigationEntity, PortalNavigationEntity } from './navigation/domain/entity/index.js'
import { OrganizationEntity, OrganizationMemberEntity } from './organization/domain/entity/index.js'
import { ProjectEntity } from './project/domain/entity/project.entity.js'
import { ResourceEntity } from './resource/domain/entity/resource.entity.js'
import { SettingEntity } from './settings/domain/entity/settings.entity.js'
import { InvitationEntity, MembershipEntity, TenantProfileEntity, TenantRecord } from './tenant/domain/entity/index.js'
import { WorkspaceEntity } from './workspace/domain/entity/workspace.entity.js'

/** Start-phase contributions for the shared Console preset. */
export function consoleContributionSource(realm: Realm, capabilities?: ConsoleCapabilities): ContributionSource {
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
      registrar.resources(
        CONSOLE_RESOURCES.filter((resource) => resource.targets.includes(target) && capabilityResource(resource.code, caps)).map((resource) => ({
          ...resource,
          targets: [target]
        }))
      )
      registrar.settings(CONSOLE_SETTINGS)
      registrar.dictionaries(CONSOLE_DICTIONARIES)
      registrar.navigation(CONSOLE_NAVIGATION.filter((nav) => (!nav.targets || nav.targets.includes(target)) && capabilityResource(nav.code, caps)))
      registrar.modules([
        { id: 'comlino.console-ui', package: '@comlino/ui-console', targets: [target] }
      ])
      registrar.pages([
        {
          id: 'console.home',
          moduleId: 'comlino.console-ui',
          resource: 'console.home:read',
          targets: [target]
        }
      ])
    }
  }
}

/** All persistence entities required by a Console application. */
export function consoleEntities(realm: 'admin' | 'portal', capabilities?: ConsoleCapabilities): Function[] {
  const caps = resolveConsoleCapabilities(capabilities)
  const identity = identityEntitiesFor(realm)
  const iam =
    realm === 'admin'
      ? { role: AdminRoleEntity, roleBinding: AdminRoleBindingEntity }
      : { role: PortalRoleEntity, roleBinding: PortalRoleBindingEntity }
  return [
    identity.user,
    identity.credential,
    identity.session,
    identity.apiKey,
    iam.role,
    iam.roleBinding,
    PermissionGrantEntity,
    DataPolicyEntity,
    TenantRecord,
    MembershipEntity,
    InvitationEntity,
    ...(caps.organization ? [OrganizationEntity, OrganizationMemberEntity] : []),
    ...(caps.workspace ? [WorkspaceEntity] : []),
    ...(caps.project ? [ProjectEntity] : []),
    ...(caps.tenantProfile ? [TenantProfileEntity] : []),
    realm === 'admin' ? AdminOperationLogEntity : PortalOperationLogEntity,
    realm === 'admin' ? AdminLoginLogEntity : PortalLoginLogEntity,
    SecurityEventEntity,
    FileRecord,
    ResourceEntity,
    realm === 'admin' ? AdminNavigationEntity : PortalNavigationEntity,
    DictionaryEntity,
    DictionaryItemEntity,
    SettingEntity
  ]
}

function capabilityResource(code: string, capabilities: ReturnType<typeof resolveConsoleCapabilities>): boolean {
  if (code.startsWith('organization.') && !capabilities.organization) return false
  if (code.startsWith('workspace.') && !capabilities.workspace) return false
  if (code.startsWith('project.') && !capabilities.project) return false
  if (code.startsWith('tenant.profile:') && !capabilities.tenantProfile) return false
  return true
}

/** Components, entities and contributions for one Console realm. */
export interface ConsolePreset {
  components: ReturnType<typeof createConsoleComponents>
  entities: Function[]
  source: ContributionSource
}

/** Build the Console preset for Admin or Portal. */
export function createConsolePreset(
  realm: 'admin' | 'portal',
  options: Omit<ConsoleComponentOptions, 'realm' | 'snapshot'> & {
    applicationId: string
    tenantInitializer?: TenantInitializer
  }
): ConsolePreset {
  return {
    components: createConsoleComponents({ ...options, realm }),
    entities: consoleEntities(realm, options.capabilities),
    source: consoleContributionSource(realm, options.capabilities)
  }
}

/** Seed resources, navigation and dictionaries; safe to run repeatedly. */
export async function seedConsole(ctx: Context): Promise<void> {
  const resources = ctx.get('resources') as { sync(): Promise<unknown> } | undefined
  if (resources) await resources.sync()
  const navigation = ctx.get('navigation') as { sync(): Promise<unknown> } | undefined
  if (navigation) await navigation.sync()
  const dictionaries = ctx.get('dictionaries') as { sync(): Promise<unknown> } | undefined
  if (dictionaries) await dictionaries.sync()
}
