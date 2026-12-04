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
import type { TenantInitializer } from './tenant/service.js'
export { createOwnerInitializer } from './tenant/initializer.js'
import { createConsoleComponents, type ConsoleComponentOptions } from './component.js'
import { ConsoleCodes, CONSOLE_DICTIONARIES, CONSOLE_MESSAGES, CONSOLE_NAVIGATION, CONSOLE_RESOURCES, CONSOLE_SETTINGS } from './contracts.js'
import { AdminLoginLogEntity, PortalLoginLogEntity, SecurityEventEntity } from './audit/entity.js'
import { AdminOperationLogEntity, PortalOperationLogEntity } from './audit/entity.js'
import { DictionaryEntity, DictionaryItemEntity } from './dictionary/entity.js'
import { FileRecord } from './file/entity.js'
import { AdminRoleBindingEntity, AdminRoleEntity, DataPolicyEntity, PermissionGrantEntity, PortalRoleBindingEntity, PortalRoleEntity } from './iam/entities.js'
import { identityEntitiesFor } from './identity/entities.js'
import { AdminNavigationEntity, PortalNavigationEntity } from './navigation/entity.js'
import { OrganizationEntity, OrganizationMemberEntity } from './organization/entity.js'
import { ProjectEntity } from './project/entity.js'
import { ResourceEntity } from './resource/entity.js'
import { SettingEntity } from './settings/entity.js'
import { InvitationEntity, MembershipEntity, TenantRecord } from './tenant/entities.js'
import { WorkspaceEntity } from './workspace/entity.js'

/** Start-phase contributions for the shared Console preset. */
export function consoleContributionSource(realm: Realm): ContributionSource {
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
        CONSOLE_RESOURCES.filter((resource) => resource.targets.includes(target)).map((resource) => ({
          ...resource,
          targets: [target]
        }))
      )
      registrar.settings(CONSOLE_SETTINGS)
      registrar.dictionaries(CONSOLE_DICTIONARIES)
      registrar.navigation(CONSOLE_NAVIGATION.filter((nav) => !nav.targets || nav.targets.includes(target)))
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
export function consoleEntities(realm: 'admin' | 'portal'): Function[] {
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
    OrganizationEntity,
    OrganizationMemberEntity,
    WorkspaceEntity,
    ProjectEntity,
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
    entities: consoleEntities(realm),
    source: consoleContributionSource(realm)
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
