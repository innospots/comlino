import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import {
  apiComponent,
  httpComponent,
  type HttpComponentOptions
} from '@comlino/service'
import { webComponent } from '@comlino/web'
import {
  consoleContributionSource,
  consoleEntities,
  createConsoleComponents,
  type ConsoleComponentOptions
} from '@comlino/console'

export interface PortalPresetOptions {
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
 * Portal preset: self-service identity/tenant flows plus the shared Console
 * domains. Admin is never imported. One portal app owns one HTTP listener.
 */
export function createPortalPreset(options: PortalPresetOptions): {
  components: ComlinoComponentDefinition[]
  entities: Function[]
  source: ReturnType<typeof consoleContributionSource>
} {
  return {
    components: [
      ...createConsoleComponents({
        applicationId: options.applicationId,
        realm: 'portal',
        tenantInitializer: options.tenantInitializer
      }),
      apiComponent(),
      webComponent(),
      httpComponent({
        listen: options.listen,
        docs: options.docs,
        multipart: options.multipart ?? true,
        csrf: options.csrf,
        bodyLimit: options.bodyLimit,
        after: ['web', ...CONSOLE_SERVICES],
        authorizationService: 'iam',
        authService: 'identity'
      })
    ],
    entities: consoleEntities('portal'),
    source: consoleContributionSource('portal')
  }
}
