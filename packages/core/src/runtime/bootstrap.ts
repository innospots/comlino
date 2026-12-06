/**
 * Convenience bootstrap: load config, create the application, collect sources and start.
 */
import { resolve } from 'node:path'
import { loadApplicationConfig, ConfigService, type ConfigLoadOptions } from '../config/index.js'
import { ComlinoApplication, type ApplicationOptions } from './application.js'
import { ContributionRegistry } from './contributions.js'
import type { ContributionSource } from './contributions.js'
import type { Realm } from '@comlino/base'
import type { CoreComponentOptions } from './core-components.js'

/** Options for loading config and starting an application in one call. */
export interface BootstrapOptions extends Omit<ApplicationOptions, 'config' | 'registry' | 'target' | 'realm'> {
  root: string
  target: Realm
  profile?: ConfigLoadOptions['profile']
  configOverrides?: Record<string, unknown>
  dataDir?: string
  sources?: ReadonlyArray<ContributionSource>
  core?: Omit<CoreComponentOptions, 'config' | 'applicationId' | 'realm' | 'target'>
}

/**
 * Convenience bootstrap used by presets, examples and tests: load config,
 * collect extension contributions, then start the Cordis application.
 */
export async function bootstrapApplication(options: BootstrapOptions): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({
    root: options.root,
    profile: options.profile,
    overrides: options.configOverrides,
    dataDir: options.dataDir
  })
  const registry = new ContributionRegistry(options.target)
  const application = new ComlinoApplication({
    ...options,
    applicationId: config.application.id,
    realm: config.application.realm,
    target: options.target,
    config: new ConfigService(
      config,
      options.root,
      resolve(options.dataDir ?? process.env.APP_DATA_DIR ?? resolve(options.root, 'data'))
    ),
    registry,
    sources: options.sources ?? []
  })
  await application.start()
  return application
}
