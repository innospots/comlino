import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createAdminPreset, seedAdminSuperRole } from '@comlino/admin'

const root = fileURLToPath(new URL('../..', import.meta.url))
const config = await loadApplicationConfig({ root })
const preset = createAdminPreset({
  applicationId: config.application.id,
  listen: true,
  docs: { enabled: true, title: 'Comlino Admin API' },
  capabilities: { organization: false, workspace: false, project: false }
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'admin',
  target: 'admin',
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
      authKeyRef: 'ADMIN_AUTH_KEY'
    }
  }
})

await app.start()
const identity = app.ctx.get('identity') as {
  register(input: { username: string; password: string; displayName?: string }): Promise<{ id: string }>
}
const username = process.env.BOOTSTRAP_ADMIN_USERNAME
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD
if (username && password) {
  try {
    const user = await identity.register({ username, password, displayName: 'Bootstrap Admin' })
    await seedAdminSuperRole(app.ctx, { userId: user.id })
    console.log(`bootstrap admin ${username} created`)
  } catch (error) {
    console.log(`bootstrap admin skipped: ${(error as Error).message}`)
  }
}
console.log('Admin example ready')
const shutdown = async () => {
  await app.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
