import { createPortalApp } from './app.js'

/**
 * Production entry: one process serving the API and the built frontend.
 *
 * `vite build` emits the bundle; this entry serves it with an SPA fallback that
 * never swallows `/api`. Packed module assets are mounted by the web host at
 * `/modules/<id>/<version>/`. The bundle-existence check lives in
 * `createPortalApp`, next to the config declaring where it is.
 */
async function main(): Promise<void> {
  const app = await createPortalApp({ listen: true, serveClient: true })
  await app.start()

  const config = (app.ctx.get('config') as { config: { server?: { host: string; port: number } } }).config
  console.log(`Portal: http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8092}`)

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
