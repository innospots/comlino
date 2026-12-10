import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AuthorizationContext, RequestContext } from '@comlino/base'
import { applyFieldPolicy } from '@comlino/core/security'
import type { RouteDefinition } from '../api/index.js'
import { formatSseEvent, SseChannel } from '../stream/index.js'
import { contentDisposition } from '../transfer/index.js'

export async function sendHttpResult(
  route: RouteDefinition,
  request: FastifyRequest,
  reply: FastifyReply,
  result: unknown,
  context: RequestContext,
  authorization?: AuthorizationContext,
  csp?: string
): Promise<unknown> {
  const mode = route.responseMode ?? 'result'
  if (mode === 'sse') {
    return sendSse(reply, result, request, csp)
  }
  if (mode === 'stream') {
    if (result && typeof result === 'object' && 'body' in (result as Record<string, unknown>)) {
      const streamResult = result as {
        body: NodeJS.ReadableStream | AsyncIterable<Uint8Array>
        contentType?: string
        fileName?: string
      }
      if (streamResult.contentType) reply.type(streamResult.contentType)
      if (streamResult.fileName) {
        if (typeof streamResult.fileName !== 'string') throw new Error('Stream fileName must be a string')
        reply.header('content-disposition', contentDisposition(streamResult.fileName))
      }
      // Downloads are authorized per caller and the URL alone is not a
      // capability (`/api/files/:id/content`), so a shared proxy must not keep
      // the body: otherwise the next caller could be served it without any
      // authorization at all.
      if (reply.getHeader('cache-control') === undefined) reply.header('cache-control', 'private, no-store')
      return reply.send(streamResult.body)
    }
    if (result === undefined || result === null) return reply.status(204).send()
    return reply.send(result as never)
  }
  if (mode === 'native') {
    if (result && typeof result === 'object' && 'statusCode' in (result as Record<string, unknown>)) {
      const native = result as {
        statusCode: number
        body: unknown
        /**
         * Response headers. An array value emits the header once per entry,
         * which is required for `set-cookie`: RFC 6265 forbids folding several
         * cookies into one comma-separated value, and a browser would then keep
         * only a single mangled cookie.
         */
        headers?: Record<string, string | string[]>
      }
      if (!Number.isInteger(native.statusCode) || native.statusCode < 100 || native.statusCode > 599) {
        throw new Error(`Invalid native response status: ${String(native.statusCode)}`)
      }
      for (const [name, value] of Object.entries(native.headers ?? {})) reply.header(name, value)
      // Native responses are per-caller too (`/api/sitemap`, `/api/pages/:id`
      // carry the caller's menus, permissions and filtered DSL). Default to
      // `no-store` unless the handler opted into its own caching policy, so a
      // shared proxy never serves one identity's bootstrap to another.
      if (native.headers?.['cache-control'] === undefined) reply.header('cache-control', 'no-store')
      return reply.status(native.statusCode).send(native.body)
    }
    if (result === undefined || result === null) return reply.status(204).send()
    reply.header('cache-control', 'no-store')
    return reply.send(result as never)
  }
  if (result === undefined) return reply.status(204).send()
  reply.header('cache-control', 'no-store')
  // Field policies are enforced in the presentation boundary as well as in
  // repositories/DTOs; SECRET fields are omitted by default.
  const data = authorization
    ? applyFieldPolicy(result, authorization.fields ?? {}, {
        ...(route.exposeSecretFields !== undefined ? { allowSecretFields: route.exposeSecretFields } : {})
      })
    : result
  return reply.status(successStatus(route)).send({
    success: true,
    code: 'OK',
    data,
    requestId: context.requestId
  })
}

async function sendSse(reply: FastifyReply, result: unknown, request: FastifyRequest, csp?: string): Promise<unknown> {
  if (!(result instanceof SseChannel) && !(result && typeof (result as AsyncIterable<unknown>)[Symbol.asyncIterator] === 'function')) {
    throw new Error('SSE route must return an SseChannel or AsyncIterable')
  }
  reply.hijack()
  const channel = result instanceof SseChannel ? result : undefined
  reply.raw.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'x-request-id': request.comlino?.requestId ?? '',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    ...(csp ? { 'content-security-policy': csp } : {})
  })
  const heartbeat = setInterval(() => {
    if (!reply.raw.writableEnded) reply.raw.write(': ping\n\n')
  }, 15_000)
  heartbeat.unref?.()
  const close = () => channel?.close()
  request.raw.on('close', close)
  try {
    for await (const event of result as AsyncIterable<{ id?: string; event?: string; data: unknown; retry?: number }>) {
      if (reply.raw.writableEnded) break
      reply.raw.write(formatSseEvent(event))
    }
  } finally {
    clearInterval(heartbeat)
    request.raw.off('close', close)
    if (!reply.raw.writableEnded) reply.raw.end()
  }
  return reply
}

export function successStatus(route: RouteDefinition): number {
  return route.successStatus ?? 200
}
