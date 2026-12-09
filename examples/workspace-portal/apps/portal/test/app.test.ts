import { describe, expect, it } from 'vitest'
import { createWorkspacePortalApp } from '../src/server/app.js'

describe('workspace-portal composition', () => {
  it('composes the fixed-tenant portal without starting it', async () => {
    const app = await createWorkspacePortalApp({ listen: false, createSchema: false, loadExtensions: false })
    const diagnostics = await app.diagnostics()
    expect(diagnostics.applicationId).toBe('example-workspace')
    expect(diagnostics.realm).toBe('portal')
    expect(diagnostics.phase).toBe('created')
  })
})
