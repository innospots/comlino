import { createAdminExampleApp } from './app.js'
import { bootstrapAdmin } from './bootstrap.js'

/** Production entry: Admin API, docs and the built Pactor SPA on one listener. */
async function main(): Promise<void> {
  const app = await createAdminExampleApp({ listen: true, serveClient: true })
  await app.start()
  await bootstrapAdmin(app)

  const config = (app.ctx.get('config') as { config: { server?: { host: string; port: number } } }).config
  console.log(`Admin: http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8091}`)

  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`Failed to start: ${error.message}`)
  process.exit(1)
})
