import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset, type PortalPresetOptions } from '@comlino/portal'
import { loadDeployment } from '@comlino/extensions'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

/**
 * Application root for this realm (`apps/portal`), independent of cwd.
 *
 * `apps/<realm>/` is a source directory of this project, not a package: the whole
 * project shares one `package.json`, one dependency tree and one lockfile.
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
 * One process serves the API and the frontend. In development the Vite dev server
 * is mounted as middleware on this same listener, so the browser sees a single
 * origin and HMR shares the port; in production the built bundle is served as
 * static files with an SPA fallback that never swallows `/api`.
 */
export async function createPortalApp(options: PortalAppOptions = {}): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const target = config.application.realm

  // Installed extensions contribute backend components. Their paths come from the
  // application config because the CLI installs into the workspace root while this
  // app runs from `apps/<realm>`.
  const deployment = await loadDeployment({
    root: appRoot,
    target,
    database: config.database?.driver ?? 'sqlite',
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
      throw new Error(`Client bundle missing at ${clientRoot}; run "pnpm build:web" first`)
    }
  }

  const preset = createPortalPreset({
    applicationId: config.application.id,
    listen: options.listen ?? true,
    profile: 'personal',
    // Digests come from the deployment because the lock knows the artifact bytes
    // while the bundle manifest knows what the browser was built with; the web
    // gate compares both to catch a repack that kept the version.
    moduleDigests: deployment.moduleDigests,
    ...(options.serveClient === true && clientRoot !== undefined
      ? { static: { root: clientRoot, spa: true, index: 'index.html' } }
      : {}),
    ...(options.middleware !== undefined ? { middleware: options.middleware } : {})
  })

  const components: ComlinoComponentDefinition[] = [...preset.components, ...deployment.components]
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
