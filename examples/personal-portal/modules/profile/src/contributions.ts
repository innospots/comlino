import type { ContributionRegistrar } from '@comlino/core/runtime'
import { resources } from './backend/resources.js'

/**
 * Start-phase declarations only: no database access, timers or external side
 * effects. Contributions are collected before any component starts.
 *
 * The resource definitions live in `backend/resources.ts` so that the code
 * enforcing them (`backend/api/`) and the code declaring them cannot drift.
 */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources(resources)
}
