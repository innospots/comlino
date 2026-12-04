import { fileURLToPath } from 'node:url'
import { loadApplicationConfig, ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'

const root = fileURLToPath(new URL('..', import.meta.url))
const config = await loadApplicationConfig({ root })
const app = new ComlinoApplication({
  applicationId: config.application.id,
  realm: 'standalone',
  target: 'standalone',
  config: new ConfigService(config, root),
  coreServices: false,
  components: [
    {
      id: 'example.hello',
      apply(ctx) {
        console.log('Hello from the Comlino minimal application')
      }
    }
  ]
})

await app.start()
console.log('minimal application ready')
const shutdown = async () => {
  await app.stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
