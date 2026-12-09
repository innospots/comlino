import { describe, expect, it } from 'vitest'
import { createAdminExampleApp } from '../src/server/app.js'

describe('admin example composition', () => {
  it('composes the admin realm without starting it', async () => {
    const app = await createAdminExampleApp({ listen: false, createSchema: false, loadExtensions: false })
    const diagnostics = await app.diagnostics()
    expect(diagnostics.applicationId).toBe('example-admin')
    expect(diagnostics.realm).toBe('admin')
    expect(diagnostics.target).toBe('admin')
    expect(diagnostics.phase).toBe('created')
  })
})
