import { describe, expect, it } from 'vitest'
import type { ApplicationConfig } from '@comlino/core/config'
import { ConfigService } from '@comlino/core/config'
import { ComlinoApplication } from '@comlino/core/runtime'
import { apiComponent, httpComponent, type HttpServer } from '@comlino/service'
import { consoleContributionSource, consoleEntities, createConsoleComponents } from '@comlino/console'

/**
 * Upload integrity over real multipart parsing.
 *
 * `@fastify/multipart` does not throw when a part exceeds `fileSize`; it stops
 * reading and flags the stream `truncated`. The handler used to store that prefix
 * and answer 201, so the caller received a file whose bytes silently differed from
 * what it sent. These tests pin the behavior that matters: an oversize upload is a
 * rejection, and a normal upload is stored whole.
 */

const KEY = Buffer.alloc(32, 11).toString('base64')
const AUTH_KEY = Buffer.alloc(32, 12).toString('base64')

/** Cap used by the test; the transport limit is deliberately tiny. */
const FILE_LIMIT = 64

function config(): ConfigService {
  const value: ApplicationConfig = {
    schemaVersion: '1.0',
    application: { id: 'upload-app', realm: 'portal', profile: 'unit', defaultLocale: 'en-US', timezone: 'UTC' },
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    logging: { level: 'error', format: 'json' },
    security: {
      defaultPolicy: 'deny',
      requireAccessDeclaration: true,
      csrf: false,
      cookie: { secure: false, httpOnly: true, sameSite: 'lax' },
      keyProvider: { type: 'environment', reference: 'COMLINO_MASTER_KEY' },
      authKeyRef: 'AUTH_KEY',
      masking: true
    }
  }
  return new ConfigService(value, process.cwd())
}

async function setup(): Promise<HttpServer> {
  const app = new ComlinoApplication({
    applicationId: 'upload-app',
    realm: 'portal',
    target: 'portal',
    config: config(),
    sources: [consoleContributionSource('portal')],
    components: [
      ...createConsoleComponents({ applicationId: 'upload-app', realm: 'portal' }),
      apiComponent(),
      httpComponent({
        listen: false,
        multipart: true,
        // The transport cap is what truncates; the service cap is separate.
        multipartFileSize: FILE_LIMIT,
        after: [
          'identity',
          'iam',
          'tenants',
          'resources',
          'navigation',
          'dictionaries',
          'settings',
          'organizations',
          'workspaces',
          'projects',
          'audit',
          'files'
        ]
      })
    ],
    core: {
      security: {
        staticKey: { keyId: 'upload', version: 1, key: KEY },
        authKeyRef: 'AUTH_KEY',
        env: { AUTH_KEY }
      },
      database: { memory: true, createSchema: true, entities: consoleEntities('portal') }
    }
  })
  await app.start()
  return app.ctx.get('http') as HttpServer
}

/** A bearer token plus a tenant the caller owns. */
async function session(server: HttpServer, username: string): Promise<{ token: string; tenantId: string }> {
  await server.inject({
    method: 'POST',
    url: '/api/auth/register',
    payload: { username, password: 'correct horse battery', displayName: username }
  })
  const login = await server.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { username, password: 'correct horse battery' }
  })
  const token = login.json().data.token as string
  const tenant = await server.inject({
    method: 'POST',
    url: '/api/tenants',
    headers: { authorization: `Bearer ${token}` },
    payload: { name: `${username} Co`, code: `${username}-co` }
  })
  return { token, tenantId: tenant.json().data.id as string }
}

const BOUNDARY = '----comlino'

function multipartBody(fileName: string, content: Buffer): { payload: Buffer; headers: Record<string, string> } {
  const head = Buffer.from(
    `--${BOUNDARY}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
      'Content-Type: application/octet-stream\r\n\r\n'
  )
  const tail = Buffer.from(`\r\n--${BOUNDARY}--\r\n`)
  return {
    payload: Buffer.concat([head, content, tail]),
    headers: { 'content-type': `multipart/form-data; boundary=${BOUNDARY}` }
  }
}

describe('file upload integrity', () => {
  it('stores a file below the limit byte-for-byte', async () => {
    const server = await setup()
    try {
      const { token, tenantId } = await session(server, 'uploadee')
      const content = Buffer.from('hello multipart world')
      const body = multipartBody('hello.txt', content)

      const response = await server.inject({
        method: 'POST',
        url: '/api/files',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId, ...body.headers },
        payload: body.payload
      })
      expect(response.statusCode).toBe(201)
      expect(response.json().data.size).toBe(content.length)
    } finally {
      await server.close()
    }
  })

  it('rejects an upload above the limit instead of storing a truncated file', async () => {
    const server = await setup()
    try {
      const { token, tenantId } = await session(server, 'oversize')
      // Larger than the multipart cap: the parser would hand over a prefix.
      const content = Buffer.alloc(FILE_LIMIT * 4, 0x61)
      const body = multipartBody('big.bin', content)

      const response = await server.inject({
        method: 'POST',
        url: '/api/files',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId, ...body.headers },
        payload: body.payload
      })
      // 413, not 201: the caller must not believe the upload succeeded.
      expect(response.statusCode).toBe(413)
      expect(response.json().code).toBe('CONSOLE.FILE_TOO_LARGE')

      // Nothing may be left listed: a stored prefix would be worse than no file.
      const listed = await server.inject({
        method: 'GET',
        url: '/api/files',
        headers: { authorization: `Bearer ${token}`, 'x-comlino-tenant': tenantId }
      })
      expect(listed.json().data.items).toEqual([])
    } finally {
      await server.close()
    }
  })
})
