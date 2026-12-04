import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { createAdminPreset, seedAdminSuperRole } from '@comlino/admin'
import { loadDeployment } from '@comlino/extensions'

const appRoot = fileURLToPath(new URL('../..', import.meta.url))
const workspaceRoot = fileURLToPath(new URL('../../../..', import.meta.url))
const config = await loadApplicationConfig({ root: appRoot })
const preset = createAdminPreset({
  applicationId: config.application.id,
  listen: true,
  docs: { enabled: true, title: 'Comlino Admin API' }
})
const deployment = await loadDeployment({
  root: workspaceRoot,
  target: 'admin',
  database: config.database?.driver ?? 'sqlite',
  allowUnsigned: true
})

const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'admin',
  target: 'admin',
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
console.log('admin application ready')
const shutdown = async () => {
  await app.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
