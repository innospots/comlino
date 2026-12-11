import { createServer } from 'vite'
import { createAdminExampleApp } from './app.js'
import { bootstrapAdmin } from './bootstrap.js'

type Next = (error?: unknown) => void
type Middleware = (request: unknown, response: unknown, next: Next) => void

/** Development entry: Admin API, docs, SPA and HMR on one port. */
async function main(): Promise<void> {
  let viteMiddleware: Middleware | undefined
  const delegate: Middleware = (request, response, next) => {
    if (!viteMiddleware) {
      next()
      return
    }
    viteMiddleware(request, response, next)
  }

  const app = await createAdminExampleApp({ listen: true, middleware: [delegate] })
  await app.start()
  await bootstrapAdmin(app)

  const http = app.ctx.get('http') as { httpServer: import('node:http').Server }
  const vite = await createServer({
    appType: 'spa',
    server: {
      middlewareMode: true,
      ws: { server: http.httpServer },
      host: '127.0.0.1'
    }
  })
  viteMiddleware = vite.middlewares as unknown as Middleware

  const config = (app.ctx.get('config') as { config: { server?: { host: string; port: number } } }).config
  console.log(`Admin dev: http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8091}`)

  const shutdown = async (): Promise<void> => {
    await vite.close().catch(() => undefined)
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`Failed to start dev server: ${error.message}`)
  process.exit(1)
})
