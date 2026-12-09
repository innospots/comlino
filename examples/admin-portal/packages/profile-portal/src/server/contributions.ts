import type { ContributionRegistrar } from '@comlino/core/runtime'
import { PORTAL_RESOURCES } from './resources.js'

/** Portal adapter contributions: only the resources its endpoints enforce. */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources(PORTAL_RESOURCES)
}
