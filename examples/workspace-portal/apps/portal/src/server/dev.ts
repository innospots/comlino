import { createServer } from 'vite'
import { bootstrapPortal } from '@comlino/portal'
import { appRoot, createWorkspacePortalApp, exampleTenant } from './app.js'

type Next = (error?: unknown) => void
type Middleware = (request: unknown, response: unknown, next: Next) => void

async function main(): Promise<void> {
  let viteMiddleware: Middleware | undefined
  const delegate: Middleware = (request, response, next) => {
    if (!viteMiddleware) {
      next()
      return
    }
    viteMiddleware(request, response, next)
  }

  const app = await createWorkspacePortalApp({ middleware: [delegate] })
  await app.start()
  await bootstrapPortal(app.ctx, {
    root: appRoot,
    tenantMode: 'single',
    tenant: exampleTenant
  })

  const http = app.ctx.get('http') as { httpServer: import('node:http').Server }
  const vite = await createServer({
    appType: 'spa',
    server: { middlewareMode: true, ws: { server: http.httpServer }, host: '127.0.0.1' }
  })
  viteMiddleware = vite.middlewares as unknown as Middleware

  console.log('Workspace Portal dev: http://127.0.0.1:8094')
  const shutdown = async (): Promise<void> => {
    await vite.close().catch(() => undefined)
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`workspace portal dev failed: ${error.message}`)
  process.exit(1)
})
