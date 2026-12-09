import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'
import { loadDeployment } from '@comlino/extensions'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

export interface PortalExampleOptions {
  listen?: boolean
  createSchema?: boolean
  /** Load enabled extensions; tests may disable this before setup. */
  loadExtensions?: boolean
}

/**
 * Multi-tenant Portal composition root.
 *
 * Scenario: `profile: 'saas'` (multi tenant, workspace, project, TenantProfile).
 * Business modules are installed through extensions; this app only composes the
 * runtime shell.
 */
export async function createMultiTenantPortalApp(
  options: PortalExampleOptions = {}
): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const deployment =
    options.loadExtensions === false
      ? undefined
      : await loadDeployment({
          root: appRoot,
          target: 'portal',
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

  const preset = createPortalPreset({
    applicationId: config.application.id,
    listen: options.listen ?? true,
    profile: 'saas'
  })

  const components: ComlinoComponentDefinition[] = [
    ...preset.components,
    ...(deployment?.components ?? [])
  ]

  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: 'portal',
    target: 'portal',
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
        authKeyRef: 'PORTAL_AUTH_KEY'
      }
    }
  })
}
