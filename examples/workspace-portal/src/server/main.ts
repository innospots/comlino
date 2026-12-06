import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createPortalPreset } from '@comlino/portal'

const root = fileURLToPath(new URL('../..', import.meta.url))
const config = await loadApplicationConfig({ root })
const preset = createPortalPreset({
  applicationId: config.application.id,
  listen: true,
  profile: 'single',
  tenant: {"code":"demo-team","name":"Demo Team","type":"TEAM"},
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'portal',
  target: 'portal',
  config: new ConfigService(config, root),
  sources: [preset.source],
  components: preset.components,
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
console.log('Workspace Portal ready')
const shutdown = async () => {
  await app.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
