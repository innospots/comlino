import type { ComlinoComponentDefinition, ContributionSnapshot } from '@comlino/core/runtime'
import type { ScopePolicy } from '@comlino/service'
import type { AuditServiceOptions } from './audit/service/audit.service.js'
import { resolveConsoleCapabilities, type ConsoleCapabilities } from './capabilities.js'
import type { IamEntitySet } from './iam/domain/types/index.js'
import type { IdentityEntitySet } from './identity/domain/types/index.js'
import type { NavigationBase } from './navigation/domain/entity/index.js'
import type { TenantType } from './tenant/domain/types/index.js'
import type { TenantInitializer } from './tenant/service/tenant.service.js'
import { createAuditComponent } from './audit/component.js'
import { createTenantsComponent } from './tenant/component.js'
import { createIamComponent } from './iam/component.js'
import { createIdentityComponent } from './identity/component.js'
import { createNavigationComponent } from './navigation/component.js'
import { createDictionariesComponent } from './dictionary/component.js'
import { createSettingsComponent } from './settings/component.js'
import { createTenantProfileComponent } from './tenant/profile.component.js'
import { workspaceComponent } from './workspace/component.js'
import { projectComponent } from './project/component.js'

/** Options used to assemble Console domain components. */
export interface ConsoleRealmEntities {
  identity: IdentityEntitySet
  iam: IamEntitySet
  audit: AuditServiceOptions['entities']
  navigation: typeof NavigationBase
}

export interface ConsoleComponentOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  entities: ConsoleRealmEntities
  snapshot?: ContributionSnapshot
  resourceAliases?: ReadonlyMap<string, string>
  scopePolicy?: ScopePolicy
  tenantInitializer?: TenantInitializer
  /** Optional modules and tenant provisioning mode. */
  capabilities?: ConsoleCapabilities
  /** Fixed tenant settings for single mode. */
  tenant?: { code?: string; name?: string; type?: TenantType }
}

/** Compose the shared Console domains for an Admin or Portal preset. */
export function createConsoleComponents(options: ConsoleComponentOptions): ComlinoComponentDefinition[] {
  const capabilities = resolveConsoleCapabilities(options.capabilities)
  const components = [
    createAuditComponent(options),
    createTenantsComponent(options, capabilities),
    createIamComponent(options),
    createIdentityComponent(options, capabilities),
    createNavigationComponent(options),
    createDictionariesComponent(options),
    createSettingsComponent(options),
  ]

  if (capabilities.tenantProfile) components.push(createTenantProfileComponent(options))
  if (capabilities.workspace) components.push(workspaceComponent)
  if (capabilities.project) components.push(projectComponent)
  return components
}
