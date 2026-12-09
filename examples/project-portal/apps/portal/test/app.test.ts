import { describe, expect, it } from 'vitest'
import { createProjectPortalApp } from '../src/server/app.js'

describe('project-portal composition', () => {
  it('composes the fixed-tenant portal without starting it', async () => {
    const app = await createProjectPortalApp({ listen: false, createSchema: false, loadExtensions: false })
    const diagnostics = await app.diagnostics()
    expect(diagnostics.applicationId).toBe('example-project')
    expect(diagnostics.realm).toBe('portal')
    expect(diagnostics.phase).toBe('created')
  })
})
