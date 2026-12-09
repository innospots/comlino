import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readPortalBootstrapFiles } from '../src/bootstrap.js'

async function rootWith(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-portal-bootstrap-'))
  await mkdir(join(root, 'config', 'bootstrap'), { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(root, 'config', 'bootstrap', name), content)
  }
  return root
}

describe('portal bootstrap files', () => {
  it('is opt-in when no files exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-portal-empty-'))
    expect(readPortalBootstrapFiles(root)).toEqual({ roles: [], users: [] })
  })

  it('reads roles and users', async () => {
    const root = await rootWith({
      'roles.yaml': 'roles:\n  - roleCode: portal_user\n    resources: [example.profile.preference:read]\n',
      'users.yaml': 'enabled: true\nusers:\n  - loginName: alice\n    password: Passw0rd!123\n    roleCodes: [portal_user]\n'
    })
    const files = readPortalBootstrapFiles(root)
    expect(files.roles[0]?.roleCode).toBe('portal_user')
    expect(files.users[0]?.loginName).toBe('alice')
  })

  it('honours users.enabled: false', async () => {
    const root = await rootWith({
      'users.yaml': 'enabled: false\nusers:\n  - loginName: alice\n    password: Passw0rd!123\n'
    })
    expect(readPortalBootstrapFiles(root).users).toEqual([])
  })
})
