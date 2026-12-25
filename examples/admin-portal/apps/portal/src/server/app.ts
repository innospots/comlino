import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset, type PortalPresetOptions } from '@comlino/portal'
import { loadDeployment, loadPackageResourceCatalogs } from '@comlino/extensions'
import { createOtpLogListenerComponent } from './otp-log-listener.js'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

/**
 * Application root for the portal realm shell.
 *
 * `apps/portal` is one workspace package holding the runtime shell; all business
 * code is installed from `modules/` through `config/extensions.yaml`.
 */
export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/** Workspace root holding `config/extensions.yaml` and the artifact store. */
export const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url))

export interface PortalAppOptions {
  /** Start the HTTP listener; tests usually pass false. */
  listen?: boolean
  /** Serve the built client bundle from this process (production). */
  serveClient?: boolean
  /** Development middleware on the same listener (Vite), for one-port dev. */
  middleware?: PortalPresetOptions['middleware']
}

/**
 * Build the Portal application.
 *
 * The app owns process assembly, realm config, shell routes and the Pactor host.
 * Business pages, routes, entities and migrations arrive from installed modules.
 */
export async function createPortalApp(options: PortalAppOptions = {}): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const target = config.application.realm

  const deployment = await loadDeployment({
    root: appRoot,
    target,
    database: config.database?.driver ?? 'sqlite',
    // The example targets the 0.1 line while the framework's default
    // compatibility version is still 1.0.0.
    frameworkVersion: '0.5.0',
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
  const preset = createPortalPreset({
    applicationId: config.application.id,
    resourceCatalogs,
    listen: options.listen ?? true,
    // The engineering shape is admin + portal; this realm's tenant mode is
    // personal, which is a deployment choice, not the project name.
    profile: 'personal',
    moduleDigests: deployment.moduleDigests,
    ...(options.serveClient === true && clientRoot !== undefined
      ? { static: { root: clientRoot, spa: true, index: 'index.html' } }
      : {}),
    ...(options.middleware !== undefined ? { middleware: options.middleware } : {})
  })

  const baseUrl = `http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8102}`
  const components: ComlinoComponentDefinition[] = [
    ...preset.components,
    ...deployment.components,
    createOtpLogListenerComponent({ baseUrl, resetPath: '/reset-password' })
  ]
  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: 'portal',
    target: 'portal',
    config: new ConfigService(config, appRoot),
    sources: [preset.source, ...deployment.sources],
    components,
    core: {
      database: {
        createSchema: config.application.profile === 'dev',
        entities: preset.entities
      },
      security: {
        keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
        authKeyRef: 'PORTAL_AUTH_KEY'
      }
    }
  })
}
