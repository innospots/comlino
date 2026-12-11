import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdminPreset, type AdminPresetOptions } from '@comlino/admin'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { loadDeployment, loadPackageResourceCatalogs } from '@comlino/extensions'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

/** Example app root, independent of the process working directory. */
export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/** Workspace root holding `config/extensions.yaml` and the artifact store. */
export const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url))

export interface AdminExampleOptions {
  /** Start the HTTP listener; tests may pass false. */
  listen?: boolean
  /** Create the dev schema before components start. */
  createSchema?: boolean
  /** Load enabled extensions; tests may disable this before setup. */
  loadExtensions?: boolean
  /** Serve the built client bundle from this process (production). */
  serveClient?: boolean
  /** Development middleware on the same listener (Vite), for one-port dev. */
  middleware?: AdminPresetOptions['middleware']
}

/**
 * Admin realm composition root.
 *
 * The example assembles the Admin preset/config/extension deployment and the
 * Pactor host; business pages and client components arrive from installed
 * extensions.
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

  const clientRoot = config.web?.clientRoot
  if (options.serveClient === true) {
    if (clientRoot === undefined) {
      throw new Error('serveClient requires web.clientRoot in the application config')
    }
    if (!existsSync(join(clientRoot, 'index.html'))) {
      throw new Error(`Client bundle missing at ${clientRoot}; run "pnpm build" first`)
    }
  }

  const { catalogs: resourceCatalogs } = await loadPackageResourceCatalogs({ root: appRoot, includeDependencies: true })
  const preset = createAdminPreset({
    applicationId: config.application.id,
    resourceCatalogs,
    listen: options.listen ?? true,
    docs: { enabled: true, title: 'Comlino Admin API' },
    capabilities: { workspace: false, project: false },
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
