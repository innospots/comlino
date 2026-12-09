import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readAdminBootstrapFiles } from '../src/bootstrap.js'

async function rootWith(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-admin-bootstrap-'))
  await mkdir(join(root, 'config', 'bootstrap'), { recursive: true })
  for (const [name, content] of Object.entries(files)) {
    await writeFile(join(root, 'config', 'bootstrap', name), content)
  }
  return root
}

describe('admin bootstrap files', () => {
  it('is opt-in when no files exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-admin-empty-'))
    expect(readAdminBootstrapFiles(root)).toEqual({ roles: [], users: [] })
  })

  it('reads roles and users', async () => {
    const root = await rootWith({
      'roles.yaml': 'roles:\n  - roleCode: sys_admin\n    administrator: true\n',
      'users.yaml': 'enabled: true\nusers:\n  - loginName: admin\n    password: Admin12345\n    roleCodes: [sys_admin]\n'
    })
    const files = readAdminBootstrapFiles(root)
    expect(files.roles[0]?.roleCode).toBe('sys_admin')
    expect(files.users[0]?.loginName).toBe('admin')
  })

  it('honours users.enabled: false', async () => {
    const root = await rootWith({
      'users.yaml': 'enabled: false\nusers:\n  - loginName: admin\n    password: Admin12345\n'
    })
    expect(readAdminBootstrapFiles(root).users).toEqual([])
  })
})
