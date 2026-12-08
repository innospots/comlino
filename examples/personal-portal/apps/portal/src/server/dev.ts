import { createServer } from 'vite'
import { createPortalApp } from './app.js'

type Next = (error?: unknown) => void
type Middleware = (request: unknown, response: unknown, next: Next) => void

/**
 * Development entry: **one process, one port**.
 *
 * The Vite dev server runs in middleware mode on the Fastify listener, so the
 * browser talks to a single origin and HMR reuses the same HTTP server. The
 * delegate is installed during `prepare()` but resolves to the Vite instance
 * created after `listen()`, because Vite needs the live Node server to attach its
 * upgrade handler.
 */
async function main(): Promise<void> {
  let viteMiddleware: Middleware | undefined
  const delegate: Middleware = (request, response, next) => {
    if (!viteMiddleware) {
      next()
      return
    }
    viteMiddleware(request, response, next)
  }

  const app = await createPortalApp({ listen: true, middleware: [delegate] })
  await app.start()

  const http = app.ctx.get('http') as { httpServer: import('node:http').Server }
  const vite = await createServer({
    appType: 'spa',
    server: {
      middlewareMode: true,
      // Reuse the Fastify listener so HMR shares the single port.
      ws: { server: http.httpServer },
      host: '127.0.0.1'
    }
  })
  viteMiddleware = vite.middlewares as unknown as Middleware

  const config = (app.ctx.get('config') as { config: { server?: { host: string; port: number } } }).config
  console.log(`Portal dev: http://${config.server?.host ?? '127.0.0.1'}:${config.server?.port ?? 8092}`)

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
