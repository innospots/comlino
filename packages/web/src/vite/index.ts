/**
 * Optional Vite middleware adapter.
 *
 * Runs Vite in middleware mode on the existing HTTP server instead of opening a
 * second port. Vite is an optional peer dependency and is imported lazily.
 */
export interface ViteDevOptions {
  /** Vite project root. */
  root: string
  /** Static public directory; defaults to public. */
  publicDir?: string
  /** Dev host hint; never expose HMR publicly by default. */
  host?: string
}

/** Connect-style middleware plus a close hook. */
export interface ViteDevAdapter {
  /** Connect-style middleware for the same Fastify HTTP server. */
  middleware: (request: unknown, response: unknown, next: (error?: unknown) => void) => void
  /** Stop the Vite dev server and release watchers. */
  close(): Promise<void>
}

/**
 * Optional Vite middleware adapter. Vite is an optional peer; applications that
 * do not enable the web dev server never load it. The adapter does not start a
 * second listener and does not expose arbitrary remote module URLs.
 */
export async function createViteDevMiddleware(options: ViteDevOptions): Promise<ViteDevAdapter> {
  let vite: {
    createServer(config: unknown): Promise<{
      middlewares: ViteDevAdapter['middleware']
      close(): Promise<void>
    }>
  }
  try {
    vite = (await import('vite' as string)) as unknown as typeof vite
  } catch {
    throw new Error('Vite is not installed; install vite as a development dependency to enable HMR')
  }
  const server = await vite.createServer({
    root: options.root,
    publicDir: options.publicDir ?? 'public',
    appType: 'spa',
    server: {
      middlewareMode: true,
      hmr: { server: undefined },
      host: options.host ?? '127.0.0.1'
    }
  })
  return {
    middleware: server.middlewares,
    close: () => server.close()
  }
}
