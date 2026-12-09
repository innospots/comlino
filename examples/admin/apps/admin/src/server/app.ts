import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createAdminPreset } from '@comlino/admin'
import { loadDeployment } from '@comlino/extensions'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

/** Example app root, independent of the process working directory. */
export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

export interface AdminExampleOptions {
  /** Start the HTTP listener; tests may pass false. */
  listen?: boolean
  /** Create the dev schema before components start. */
  createSchema?: boolean
  /** Load enabled extensions; tests may disable this before setup. */
  loadExtensions?: boolean
}

/**
 * Admin realm composition root.
 *
 * The example only assembles the Admin preset/config/extension deployment; it
 * does not own business domains or Portal code.
 */
export async function createAdminExampleApp(
  options: AdminExampleOptions = {}
): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const deployment =
    options.loadExtensions === false
      ? undefined
      : await loadDeployment({
          root: appRoot,
          target: 'admin',
          database: config.database?.driver ?? 'sqlite',
          frameworkVersion: '0.1.0',
          allowUnsigned: config.application.profile !== 'prod',
          ...(config.extensionsRoot !== undefined ? { storeRoot: config.extensionsRoot } : {}),
          ...(config.extensionsFile !== undefined ? { desiredPath: config.extensionsFile } : {}),
          ...(config.lockFile !== undefined ? { lockPath: config.lockFile } : {}),
          verifyLock: config.application.profile === 'prod'
        }).catch((error: Error) => {
          throw new Error(`Extension deployment failed: ${error.message}`)
        })

  const preset = createAdminPreset({
    applicationId: config.application.id,
    listen: options.listen ?? true,
    docs: { enabled: true, title: 'Comlino Admin API' },
    capabilities: { organization: false, workspace: false, project: false },
    ...(deployment !== undefined ? { moduleDigests: deployment.moduleDigests } : {})
  })

  const components: ComlinoComponentDefinition[] = [
    ...preset.components,
    ...(deployment?.components ?? [])
  ]

  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: 'admin',
    target: 'admin',
    config: new ConfigService(config, appRoot),
    sources: [preset.source, ...(deployment?.sources ?? [])],
    components,
    core: {
      database: {
        createSchema: options.createSchema ?? config.application.profile === 'dev',
        entities: preset.entities
      },
      security: {
        keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
        authKeyRef: 'ADMIN_AUTH_KEY'
      }
    }
  })
}
