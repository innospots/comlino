import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { helloComponent } from '@comlino/example-minimal-hello'

export const appRoot = fileURLToPath(new URL('..', import.meta.url))

/**
 * Minimal Cordis application: no database, HTTP or full security provider.
 * It exists to verify the runtime and contribution lifecycle in isolation.
 */
export async function createMinimalApp(): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: 'standalone',
    target: 'standalone',
    config: new ConfigService(config, appRoot),
    coreServices: false,
    components: [helloComponent]
  })
}
