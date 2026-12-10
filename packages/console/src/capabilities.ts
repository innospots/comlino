/**
 * Console capability profiles.
 *
 * Capabilities choose which optional domain modules are mounted and which
 * persistence entities are registered. Tenant remains the stable isolation boundary.
 */
export type TenantMode = 'multi' | 'single' | 'personal'

/** Optional Console modules for one deployment. */
export interface ConsoleCapabilities {
  /** multi: tenants are created/joined by users; single: one fixed tenant; personal: one tenant per user. */
  tenantMode?: TenantMode
  /** Optional tenant profile (personal/team/organization metadata). */
  tenantProfile?: boolean
  /** Optional workspace module under a tenant. */
  workspace?: boolean
  /** Optional project module under a workspace. */
  project?: boolean
}

/** Resolved capabilities; defaults preserve the existing full Console profile. */
export interface ResolvedConsoleCapabilities {
  tenantMode: TenantMode
  tenantProfile: boolean
  workspace: boolean
  project: boolean
}

/** Resolve omitted capability flags without surprising existing applications. */
export function resolveConsoleCapabilities(input: ConsoleCapabilities = {}): ResolvedConsoleCapabilities {
  const workspace = input.workspace ?? true
  const project = input.project ?? true
  if (project && !workspace) throw new Error('project capability requires workspace capability')
  const tenantMode = input.tenantMode ?? 'multi'
  if (tenantMode !== 'multi' && tenantMode !== 'single' && tenantMode !== 'personal') {
    throw new Error(`invalid tenant mode: ${String(tenantMode)}`)
  }
  return {
    tenantMode,
    tenantProfile: input.tenantProfile ?? false,
    workspace,
    project
  }
}
