import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'
import { loadDeployment } from '@comlino/extensions'

const appRoot = fileURLToPath(new URL('../..', import.meta.url))
const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const config = await loadApplicationConfig({ root: appRoot })
const preset = createPortalPreset({
  applicationId: config.application.id,
  listen: true,
  docs: { enabled: true, title: 'Comlino Portal API' }
})
const deployment = await loadDeployment({
  root: workspaceRoot,
  target: 'portal',
  database: config.database?.driver ?? 'sqlite',
  allowUnsigned: true
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, appRoot),
  sources: [preset.source, ...deployment.sources],
  components: [...preset.components, ...deployment.components],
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

await app.start()
console.log('portal application ready')
const shutdown = async () => {
  await app.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
