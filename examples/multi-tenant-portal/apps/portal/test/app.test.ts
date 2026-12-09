import { describe, expect, it } from 'vitest'
import { createMultiTenantPortalApp } from '../src/server/app.js'

describe('multi-tenant portal composition', () => {
  it('composes the saas portal profile without starting it', async () => {
    const app = await createMultiTenantPortalApp({ listen: false, createSchema: false, loadExtensions: false })
    const diagnostics = await app.diagnostics()
    expect(diagnostics.applicationId).toBe('example-multi-tenant')
    expect(diagnostics.realm).toBe('portal')
    expect(diagnostics.phase).toBe('created')
  })
})
