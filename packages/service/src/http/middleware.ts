import type { FastifyInstance } from 'fastify'

/**
 * Normalize a static asset mount prefix: leading slash, no trailing slash.
 * A root mount (`/`) is rejected because it would shadow every route.
 */
export function normalizeAssetPrefix(prefix: string): string {
  const trimmed = (prefix || '/').trim()
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  const normalized = withLeading.replace(/\/+$/, '')
  if (normalized === '') {
    throw new Error('Asset prefix must not be the site root; use a dedicated prefix such as /modules')
  }
  return normalized
}


/**
 * Path prefixes owned by the server. Connect middleware (dev frontend server)
 * never sees them, so it cannot shadow API, health, docs, asset or socket routes.
 */
const RESERVED_MIDDLEWARE_PREFIXES = ['/api', '/health', '/docs', '/assets', '/modules', '/ws']

/**
 * Mount connect-style middleware (e.g. the Vite dev server) on the same
 * listener. Paths owned by the API are always skipped so a frontend
 * middleware can never shadow declared routes or system endpoints.
 * `@fastify/middie` is imported lazily: production never loads it.
 */
export async function mountMiddleware(
  app: FastifyInstance,
  middleware: ReadonlyArray<(request: unknown, response: unknown, next: (error?: unknown) => void) => void>
): Promise<void> {
  let middie: (instance: FastifyInstance, options: Record<string, unknown>) => Promise<void>
  try {
    const mod = (await import('@fastify/middie')) as unknown as { default: typeof middie }
    middie = mod.default
  } catch {
    throw new Error(
      'HTTP middleware was configured but @fastify/middie is not installed; install it as a development dependency'
    )
  }
  await app.register(middie, { hook: 'onRequest' })
  const use = (app as unknown as { use: (handler: unknown) => void }).use.bind(app)
  use((request: unknown, response: unknown, next: (error?: unknown) => void): void => {
    const url = (request as { url?: string }).url ?? ''
    const path = url.split('?')[0] || '/'
    if (RESERVED_MIDDLEWARE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) {
      next()
      return
    }
    // Compose the configured chain with connect semantics: each handler runs
    // until one calls next(), then the following handler takes over.
    let index = -1
    const dispatch = (error?: unknown): void => {
      if (error) {
        next(error)
        return
      }
      index += 1
      const handler = middleware[index]
      if (!handler) {
        next()
        return
      }
      try {
        handler(request, response, dispatch)
      } catch (thrown) {
        next(thrown)
      }
    }
    dispatch()
  })
}
