import type { ContributionRegistrar } from '@comlino/core/runtime'
import { ADMIN_RESOURCES } from './resources.js'

/** Admin adapter contributions: system-scope resources only. */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources(ADMIN_RESOURCES)
}
