import { describe, expect, it } from 'vitest'
import { buildOpenApi, type RouteDefinition } from '@comlino/service'

function route(overrides: Partial<RouteDefinition> & Pick<RouteDefinition, 'id' | 'method' | 'path'>): RouteDefinition {
  return {
    access: { type: 'public' },
    handler: () => undefined,
    ...overrides
  }
}

describe('OpenAPI generation', () => {
  it('documents result, stream, SSE, 204 and native responses', () => {
    const document = buildOpenApi(
      [
        route({
          id: 'items.create',
          method: 'POST',
          path: '/api/items',
          successStatus: 201,
          access: { type: 'authenticated' },
          schema: {
            body: {
              type: 'object',
              required: ['name'],
              properties: { name: { type: 'string' } }
            }
          }
        }),
        route({
          id: 'files.download',
          method: 'GET',
          path: '/api/files/:id',
          responseMode: 'stream',
          access: { type: 'resource', resource: 'cm.file:download', scope: 'tenant' },
          schema: {
            params: {
              type: 'object',
              required: ['id'],
              properties: { id: { type: 'string' } }
            }
          }
        }),
        route({ id: 'events.stream', method: 'GET', path: '/api/events', responseMode: 'sse' }),
        route({ id: 'items.remove', method: 'DELETE', path: '/api/items/:id', successStatus: 204 }),
        route({ id: 'system.health', method: 'GET', path: '/health/live', system: true, responseMode: 'native' })
      ],
      { title: 'Test API', version: '1.0.0' }
    ) as any

    expect(document.openapi).toBe('3.1.0')
    expect(document.paths['/health/live']).toBeUndefined()

    const created = document.paths['/api/items'].post
    expect(created.responses['201'].content['application/json'].schema.required).toContain('success')
    expect(created.security).toEqual([{ bearerAuth: [] }])
    expect(created.requestBody.required).toBe(true)

    const download = document.paths['/api/files/{id}'].get
    expect(download.responses['200'].content['application/octet-stream'].schema.format).toBe('binary')
    expect(download.parameters[0]).toMatchObject({ name: 'id', in: 'path', required: true })

    const events = document.paths['/api/events'].get
    expect(events.responses['200'].content['text/event-stream']).toBeTruthy()

    expect(document.paths['/api/items/{id}'].delete.responses['204']).toEqual({ description: 'No Content' })
    expect(document.components.securitySchemes.bearerAuth).toEqual({ type: 'http', scheme: 'bearer' })
  })
})
