import type { ContributionRegistrar } from '@comlino/core/runtime'

/**
 * Start-phase declarations only: no database access, timers or external side
 * effects. Contributions are collected before any component starts.
 */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources([
    {
      code: 'profile.preference:read',
      labelKey: 'profile.preference.read',
      scope: 'tenant',
      targets: ['portal']
    }
  ])
}
