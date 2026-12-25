import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createAdminPreset, type AdminPresetOptions } from '@comlino/admin'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { loadDeployment, loadPackageResourceCatalogs } from '@comlino/extensions'
import { createOtpLogListenerComponent } from './otp-log-listener.js'
import type { ComlinoComponentDefinition } from '@comlino/core/runtime'

/**
 * Application root for the admin realm shell.
 *
 * Admin and portal are separate processes with separate identity domains, auth
 * keys and ports. They share the physical database and the same module
 * artifacts; endpoint layers are selected by the deployment target.
 */
export const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/** Workspace root holding `config/extensions.yaml` and the artifact store. */
export const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url))

export interface AdminAppOptions {
  listen?: boolean
  serveClient?: boolean
  middleware?: AdminPresetOptions['middleware']
}

export async function createAdminApp(options: AdminAppOptions = {}): Promise<ComlinoApplication> {
  const config = await loadApplicationConfig({ root: appRoot })
  const target = config.application.realm

  const deployment = await loadDeployment({
    root: appRoot,
    target,
    database: config.database?.driver ?? 'sqlite',
    // The example targets the 0.1 line while the framework's default
    // compatibility version is still 1.0.0.
    frameworkVersion: '0.3.0',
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
    moduleDigests: deployment.moduleDigests,
    capabilities: { workspace: false, project: false },
    ...(options.serveClient === true && clientRoot !== undefined
      ? { static: { root: clientRoot, spa: true, index: 'index.html' } }
      : {}),
    ...(options.middleware !== undefined ? { middleware: options.middleware } : {})
  })

  const baseUrl = `http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8101}`
  const components: ComlinoComponentDefinition[] = [
    ...preset.components,
    ...deployment.components,
    createOtpLogListenerComponent({ baseUrl, resetPath: '/admin/reset-password' })
  ]
  return new ComlinoApplication({
    applicationId: config.application.id,
    realm: 'admin',
    target: 'admin',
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
        authKeyRef: 'ADMIN_AUTH_KEY'
      }
    }
  })
}
