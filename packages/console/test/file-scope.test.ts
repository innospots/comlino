import { Context } from 'cordis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import { createOrm, DatabaseService, type Orm } from '@comlino/core/database'
import { LocalStorageProvider, StorageService } from '@comlino/core/storage'
import { FileService, FileRepository, consoleEntities } from '@comlino/console'
import { tmpdir } from 'node:os'
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * File isolation.
 *
 * Files are scoped by `scopeKey` (the compact scope of the request), so a row
 * written in one tenant must be unreachable from another and from a broader
 * scope. These assertions existed only through the HTTP test before.
 */

let orm: Orm
let db: DatabaseService
let storage: StorageService
let root: string

beforeAll(async () => {
  orm = await createOrm({
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    entities: consoleEntities('portal', { tenantProfile: true }) as never,
    memory: true
  })
  db = new DatabaseService(new Context(), orm)
  await db.createSchema()
  root = await mkdtemp(join(tmpdir(), 'comlino-files-'))
  storage = new StorageService(new Context(), new LocalStorageProvider(root))
})

afterAll(async () => {
  await orm.close(true)
  await rm(root, { recursive: true, force: true })
})

function contextFor(
  resource: string,
  scope: AuthorizationContext['scope'],
  principalId = 'u1'
): AuthorizationContext {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal: { id: principalId, kind: 'user' },
    scope,
    locale: 'en-US',
    timezone: 'UTC',
    resource,
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

function service(): FileService {
  return new FileService({
    applicationId: 'app',
    realm: 'portal',
    storage,
    repository: new FileRepository(db, { applicationId: 'app', realm: 'portal' })
  })
}

const t1 = { type: 'tenant' as const, tenantId: 't1' }
const t2 = { type: 'tenant' as const, tenantId: 't2' }

describe('file scope isolation', () => {
  it('hides a file from another tenant and from a broader scope', async () => {
    const files = service()
    const uploaded = await files.upload(contextFor('cm.file:upload', t1), Buffer.from('hello'), {
      name: 'a.txt'
    })

    // Same tenant, same resource: visible.
    const own = await files.list(contextFor('cm.file:list', t1))
    expect(own.items.map((item) => item.id)).toContain(uploaded.id)

    // Other tenant: not visible, and a direct id lookup is a 404 rather than a
    // permission error, so the id cannot be probed.
    const other = await files.list(contextFor('cm.file:list', t2))
    expect(other.items.map((item) => item.id)).not.toContain(uploaded.id)
    await expect(files.download(contextFor('cm.file:download', t2), uploaded.id)).rejects.toThrow(
      /NOT_FOUND/
    )

    // System scope has a different scopeKey, so it is not a superset here: the
    // metadata is keyed by the exact scope the file was written in.
    await expect(
      files.download(contextFor('cm.file:download', { type: 'system' }), uploaded.id)
    ).rejects.toThrow(/NOT_FOUND/)
  })

  it('rejects a context whose resource does not match the operation', async () => {
    const files = service()
    // A list grant must not be usable to upload.
    await expect(
      files.upload(contextFor('cm.file:list', t1), Buffer.from('x'), { name: 'x.txt' })
    ).rejects.toThrow(/FORBIDDEN|resource mismatch/)
  })

  it('rejects a file over the size limit and stores nothing', async () => {
    const limited = new FileService({
      applicationId: 'app',
      realm: 'portal',
      storage,
      repository: new FileRepository(db, { applicationId: 'app', realm: 'portal' }),
      maxBytes: 8
    })
    const before = await limited.list(contextFor('cm.file:list', t1))
    await expect(
      limited.upload(contextFor('cm.file:upload', t1), Buffer.from('this is longer than eight'), {
        name: 'big.txt'
      })
    ).rejects.toThrow(/FILE_TOO_LARGE|file/i)
    // No metadata row was persisted, so nothing references the rejected bytes.
    const after = await limited.list(contextFor('cm.file:list', t1))
    expect(after.total).toBe(before.total)
  })

  it('soft-deletes metadata and removes the object', async () => {
    const files = service()
    const uploaded = await files.upload(contextFor('cm.file:upload', t1), Buffer.from('bye'), {
      name: 'b.txt'
    })
    await files.delete(contextFor('cm.file:delete', t1), uploaded.id)
    await expect(files.download(contextFor('cm.file:download', t1), uploaded.id)).rejects.toThrow(
      /NOT_FOUND/
    )
    const listed = await files.list(contextFor('cm.file:list', t1))
    expect(listed.items.map((item) => item.id)).not.toContain(uploaded.id)
  })
})
