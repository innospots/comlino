import { describe, expect, it } from 'vitest'
import { createMinimalApp } from '../src/app.js'

describe('minimal application composition', () => {
  it('creates a standalone runtime without starting it', async () => {
    const app = await createMinimalApp()
    const diagnostics = await app.diagnostics()
    expect(diagnostics.applicationId).toBe('comlino-minimal')
    expect(diagnostics.realm).toBe('standalone')
    expect(diagnostics.phase).toBe('created')
  })
})
