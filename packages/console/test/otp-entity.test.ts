import { describe, expect, it } from 'vitest'
import { createOrm, type EntityClassLike } from '@comlino/core/database'
import { consoleEntities } from '@comlino/console'
import { adminRealmEntities } from '@comlino/admin'
import { portalRealmEntities } from '@comlino/portal'

describe('OTP and user contact schema metadata', () => {
  it('declares cm_otp and phone_normalized on both realm user tables', async () => {
    const capabilities = { workspace: true, project: true }
    const orm = await createOrm({
      database: {
        driver: 'sqlite',
        connection: { filename: ':memory:' },
        options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
      },
      entities: [
        ...consoleEntities('admin', adminRealmEntities, capabilities),
        ...consoleEntities('portal', portalRealmEntities, capabilities)
      ] as EntityClassLike[],
      memory: true
    })
    const tables = [...orm.getMetadata().getAll().values()]
    const otp = tables.find((table) => table.tableName === 'cm_otp')
    expect(otp).toBeDefined()
    expect(otp?.props.some((prop) => prop.name === 'channel')).toBe(true)
    expect(otp?.props.some((prop) => prop.name === 'realm')).toBe(true)
    expect(otp?.props.some((prop) => prop.name === 'expiresAt')).toBe(true)
    for (const table of ['adm_user', 'ptl_user']) {
      const user = tables.find((entry) => entry.tableName === table)
      expect(user?.props.some((prop) => prop.name === 'phoneNormalized'), table).toBe(true)
    }
    await orm.close(true)
  })
})
