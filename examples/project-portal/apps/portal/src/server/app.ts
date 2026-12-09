import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset, type PortalPresetOptions } from '@comlino/portal'
import { loadDeployment } from '@comlino/extensions'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/** Fixed tenant used by this example. */
export const exampleTenant = { code: 'demo-project-team', name: 'Demo Project Team', type: 'TEAM' } as const

export interface PortalExampleOptions {
  listen?: boolean
  createSchema?: boolean
  /** Load enabled extensions; tests may disable this before setup. */
  loadExtensions?: boolean
  /** Serve the built Pactor SPA from this process. */
  serveClient?: boolean
  /** Vite middleware on the same listener for dev. */
  middleware?: PortalPresetOptions['middleware']
}

/**
 * Single fixed tenant with workspace and project enabled.
 *
 * The app only composes the Portal preset; business modules are installed through
 * extensions.
 */
export async function createProjectPortalApp(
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

  const clientRoot = config.web?.clientRoot
  if (options.serveClient === true) {
    if (clientRoot === undefined) throw new Error('serveClient requires web.clientRoot')
    if (!existsSync(join(clientRoot, 'index.html'))) {
      throw new Error(`Client bundle missing at ${clientRoot}; run "pnpm build" first`)
    }
  }

  const preset = createPortalPreset({
    applicationId: config.application.id,
    listen: options.listen ?? true,
    profile: 'single',
    capabilities: { project: true },
    tenant: exampleTenant,
    ...(deployment !== undefined ? { moduleDigests: deployment.moduleDigests } : {}),
    ...(options.serveClient === true && clientRoot !== undefined
      ? { static: { root: clientRoot, spa: true, index: 'index.html' } }
      : {}),
    ...(options.middleware !== undefined ? { middleware: options.middleware } : {})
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
