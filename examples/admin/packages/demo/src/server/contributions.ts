import type { ContributionRegistrar } from '@comlino/core/runtime'
import { DEMO_RESOURCES } from './resources.js'

/** Demo extension contributions: system-scope resources and server messages. */
export function contribute(registrar: ContributionRegistrar): void {
  registrar.resources(DEMO_RESOURCES)
  registrar.messages('example.admin.demo', './resources/i18n')
}
