import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpComponentOptions } from '@comlino/service'
import { webComponent } from '@comlino/web'
import {
  consoleContributionSource,
  consoleEntities,
  createConsoleComponents,
  type ConsoleComponentOptions
} from '@comlino/console'
import { createAdminOperationsComponents, ADMIN_OPERATION_ENTITIES } from './operations.js'

export interface AdminPresetOptions {
  applicationId: string
  listen?: boolean
  docs?: HttpComponentOptions['docs']
  multipart?: boolean
  csrf?: HttpComponentOptions['csrf']
  bodyLimit?: number
  tenantInitializer?: ConsoleComponentOptions['tenantInitializer']
}

const CONSOLE_SERVICES = [
  'identity',
  'iam',
  'tenants',
  'resources',
  'navigation',
  'dictionaries',
  'settings',
  'organizations',
  'workspaces',
  'projects',
  'audit',
  'files'
]

/**
 * Admin preset: operational identity domain plus read/controlled access to
 * Portal business data through shared Console domain services. It never calls
 * the Portal HTTP service and never shares tokens/keys with Portal.
 */
export function createAdminPreset(options: AdminPresetOptions): {
  components: ComlinoComponentDefinition[]
  entities: Function[]
  source: ReturnType<typeof consoleContributionSource>
} {
  const consoleComponents = createConsoleComponents({
    applicationId: options.applicationId,
    realm: 'admin',
    tenantInitializer: options.tenantInitializer
  })
  return {
    components: [
      ...consoleComponents,
      ...createAdminOperationsComponents({ applicationId: options.applicationId }),
      apiComponent(),
      webComponent(),
      httpComponent({
        listen: options.listen,
        docs: options.docs,
        multipart: options.multipart ?? true,
        csrf: options.csrf,
        bodyLimit: options.bodyLimit,
        after: ['web', ...CONSOLE_SERVICES, 'operations'],
        authorizationService: 'iam',
        authService: 'identity'
      })
    ],
    entities: [...consoleEntities('admin'), ...ADMIN_OPERATION_ENTITIES],
    source: consoleContributionSource('admin')
  }
}

export * from './operations.js'
export { seedAdminSuperRole, AdminOperationsService } from './operations.js'
