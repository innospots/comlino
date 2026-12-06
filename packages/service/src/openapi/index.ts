/**
 * OpenAPI 3.1 generation from declared routes.
 *
 * The declaration registry is the source of truth, not Fastify internal schemas.
 * Docs can be disabled or protected by the application in production.
 */
import { normalizePath, type RouteDefinition } from '../api/index.js'

/** OpenAPI document metadata. */
export interface OpenApiOptions {
  /** API title shown in the document info block. */
  title: string
  /** API version shown in the document info block. */
  version: string
  /** Optional API description. */
  description?: string
  /** Optional absolute server URL. */
  serverUrl?: string
  /** Omit security schemes for public docs if needed. */
  securitySchemes?: Record<string, unknown>
}

/**
 * Generate an OpenAPI 3.1 document from declared routes. Fastify's internal
 * schema is not the source of truth; the declaration registry is.
 */
export function buildOpenApi(routes: ReadonlyArray<RouteDefinition>, options: OpenApiOptions): Record<string, unknown> {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const route of routes) {
    if (route.system) continue
    const path = normalizePath(route.path).replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '{$1}')
    const pathItem = (paths[path] ??= {})
    const successStatus = String(route.successStatus ?? 200)
    const responses: Record<string, unknown> = {
      default: {
        description: 'Error response',
        content: { 'application/json': { schema: errorResultSchema() } }
      }
    }
    if (route.successStatus === 204) {
      responses['204'] = { description: 'No Content' }
    } else if (route.responseMode === 'sse') {
      responses[successStatus] = {
        description: 'Server-Sent Events stream',
        content: { 'text/event-stream': { schema: { type: 'string' } } }
      }
    } else if (route.responseMode === 'stream') {
      responses[successStatus] = {
        description: 'Binary or text stream',
        content: { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } }
      }
    } else {
      responses[successStatus] = {
        description: 'Successful response',
        content: {
          'application/json': {
            schema: route.responseMode === 'native' ? route.schema?.response ?? {} : resultSchema()
          }
        }
      }
    }
    const operation: Record<string, unknown> = {
      operationId: route.id,
      summary: route.summary,
      tags: route.tags,
      responses
    }
    if (route.schema?.params) operation.parameters = [...(operation.parameters as unknown[] ?? []), ...toParameters(route.schema.params, 'path')]
    if (route.schema?.querystring) operation.parameters = [...(operation.parameters as unknown[] ?? []), ...toParameters(route.schema.querystring, 'query')]
    if (route.schema?.headers) operation.parameters = [...(operation.parameters as unknown[] ?? []), ...toParameters(route.schema.headers, 'header')]
    if (route.schema?.body) {
      operation.requestBody = {
        required: true,
        content: { 'application/json': { schema: route.schema.body } }
      }
    }
    if (route.access.type !== 'public') {
      operation.security = [{ bearerAuth: [] }]
    }
    pathItem[route.method.toLowerCase()] = operation
  }
  return {
    openapi: '3.1.0',
    info: {
      title: options.title,
      version: options.version,
      description: options.description
    },
    ...(options.serverUrl ? { servers: [{ url: options.serverUrl }] } : {}),
    paths,
    components: {
      securitySchemes: options.securitySchemes ?? {
        bearerAuth: { type: 'http', scheme: 'bearer' }
      },
      schemas: {
        Result: resultSchema(),
        ErrorResult: errorResultSchema()
      }
    }
  }
}

function toParameters(schema: unknown, location: 'path' | 'query' | 'header'): Array<Record<string, unknown>> {
  if (!schema || typeof schema !== 'object') return []
  const objectSchema = schema as { properties?: Record<string, unknown>; required?: string[] }
  return Object.entries(objectSchema.properties ?? {}).map(([name, property]) => ({
    name,
    in: location,
    required: location === 'path' ? true : objectSchema.required?.includes(name) ?? false,
    schema: property
  }))
}

function resultSchema(): Record<string, unknown> {
  return {
    type: 'object',
    required: ['success', 'code', 'requestId'],
    properties: {
      success: { const: true },
      code: { const: 'OK' },
      data: {},
      requestId: { type: 'string' }
    }
  }
}

function errorResultSchema(): Record<string, unknown> {
  return {
    type: 'object',
    required: ['success', 'code', 'message', 'requestId'],
    properties: {
      success: { const: false },
      code: { type: 'string' },
      message: { type: 'string' },
      requestId: { type: 'string' },
      details: { type: 'array', items: { type: 'object' } }
    }
  }
}

/** Minimal HTML docs page; Scalar can be added as an optional adapter. */
export function renderDocsHtml(openapiUrl: string, title: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="font-family:system-ui;max-width:920px;margin:40px auto">
<h1>${escapeHtml(title)}</h1><p>OpenAPI document: <a href="${escapeHtml(openapiUrl)}">${escapeHtml(openapiUrl)}</a></p>
<pre id="spec">Loading…</pre>
<script>fetch(${JSON.stringify(openapiUrl)}).then(r=>r.json()).then(v=>{document.getElementById('spec').textContent=JSON.stringify(v,null,2)})</script>
</body></html>`
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
}
