import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runCommand } from '@comlino/cli'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function temp(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'comlino-cli-'))
  dirs.push(dir)
  return dir
}

describe('cli scaffolding', () => {
  it('creates a portal application with config and runtime entry', async () => {
    const cwd = await temp()
    await runCommand('create', { cwd, json: true, profile: 'dev', name: 'demo', preset: 'portal' })
    const root = join(cwd, 'demo')
    expect(existsSync(join(root, 'apps', 'portal', 'src', 'server', 'main.ts'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'src', 'server', 'dev.ts'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'src', 'web', 'App.tsx'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'vite.config.ts'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'config', 'application.dev.yaml'))).toBe(true)
    expect(existsSync(join(root, 'config', 'extensions.yaml'))).toBe(true)
    const app = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'app.ts'), 'utf8')
    expect(app).toContain('createPortalPreset')
    expect(app).toContain("applicationId: config.application.id")
    const main = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'main.ts'), 'utf8')
    expect(main).toContain('createApp')
    const config = await readFile(join(root, 'apps', 'portal', 'config', 'application.dev.yaml'), 'utf8')
    expect(config).toContain('clientRoot: ./dist/web')
    expect(config).toContain('defaultLayout: admin')
  })

  it('writes the requested profile and a service-only skeleton', async () => {
    const cwd = await temp()
    await runCommand('create', { cwd, json: true, profile: 'staging', name: 'service-demo', preset: 'service' })
    const root = join(cwd, 'service-demo')
    const main = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'main.ts'), 'utf8')
    expect(main).toContain("app.hello")
    expect(main).not.toContain('createPortalPreset')
    const config = await readFile(join(root, 'apps', 'portal', 'config', 'application.staging.yaml'), 'utf8')
    expect(config).toContain('profile: staging')
    expect(config).not.toContain('web:')
    const prod = await readFile(join(root, 'apps', 'portal', 'config', 'application.prod.yaml'), 'utf8')
    expect(prod).toContain('profile: prod')
    expect(prod).not.toContain('hmr: true')
  })

  it('rejects a non-empty target directory', async () => {
    const cwd = await temp()
    await runCommand('create', { cwd, json: true, profile: 'dev', name: 'demo', preset: 'minimal' })
    await expect(
      runCommand('create', { cwd, json: true, profile: 'dev', name: 'demo', preset: 'minimal' })
    ).rejects.toThrow(/not empty/)
  })

  it('preserves a fully qualified extension id', async () => {
    const cwd = await temp()
    await writeFile(join(cwd, 'package.json'), '{}\n')
    await runCommand('generate-extension', {
      cwd,
      root: cwd,
      json: true,
      profile: 'dev',
      name: 'acme.customer',
      type: 'fullstack'
    })
    const manifest = await readFile(join(cwd, 'modules', 'customer', 'extension.yaml'), 'utf8')
    expect(manifest).toContain('id: acme.customer')
    await runCommand('generate-domain', {
      cwd,
      root: cwd,
      json: true,
      profile: 'dev',
      name: 'audit-log',
      extension: join(cwd, 'modules', 'customer'),
      scope: 'system'
    })
    const repository = await readFile(
      join(cwd, 'modules', 'customer', 'src', 'audit-log', 'repository', 'audit-log.repository.ts'),
      'utf8'
    )
    expect(repository).toContain('BaseRepository')
    expect(repository).toContain("idField: 'auditLogId'")
    expect(repository).toContain("resource: 'acme.customer.audit-log:list'")
    const entity = await readFile(join(cwd, 'modules', 'customer', 'src', 'audit-log', 'domain', 'entity', 'audit-log.entity.ts'), 'utf8')
    expect(entity).toContain('extends ApplicationScopedEntity')
    expect(entity).toContain("tableName: 'customer_audit_log'")
  })

  it('generates a fullstack extension and validates it', async () => {
    const cwd = await temp()
    await runCommand('create', { cwd, json: true, profile: 'dev', name: 'demo', preset: 'portal' })
    const root = join(cwd, 'demo')
    await runCommand('generate-extension', { cwd: root, root, json: true, profile: 'dev', name: 'customer', type: 'fullstack' })
    const extensionDir = join(root, 'modules', 'customer')
    expect(existsSync(join(extensionDir, 'extension.yaml'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'contributions.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'module', 'yaml', 'pages', 'home.page.yaml'))).toBe(true)
    expect(existsSync(join(extensionDir, 'module', 'yaml', 'sitemap.yaml'))).toBe(true)
    expect(existsSync(join(extensionDir, 'module', 'pactor.module.json'))).toBe(true)
    expect(existsSync(join(extensionDir, 'resource-catalog.yaml'))).toBe(true)
    const catalog = await readFile(join(extensionDir, 'resource-catalog.yaml'), 'utf8')
    expect(catalog).toContain('catalogId: example.customer')
    await runCommand('extension-validate', { cwd: root, root, json: true, profile: 'dev', path: extensionDir })
    await runCommand('extension-pack', { cwd: root, root, json: true, profile: 'dev', path: extensionDir, format: 'tgz' })
    await runCommand('extension-install', { cwd: root, root, json: true, profile: 'dev', source: join(extensionDir, 'dist', 'example.customer-0.1.0.tgz') })
    await runCommand('extension-enable', { cwd: root, root, json: true, profile: 'dev', id: 'example.customer', target: 'portal' })
    const desired = await readFile(join(root, 'config', 'extensions.yaml'), 'utf8')
    expect(desired).toContain('example.customer')
    const planFile = join(root, 'plan.json')
    await runCommand('extension-plan', { cwd: root, root, json: true, profile: 'dev', out: planFile })
    const plan = JSON.parse(await readFile(planFile, 'utf8'))
    expect(plan.actions.some((action: { type: string }) => action.type === 'INSTALL')).toBe(true)
    await runCommand('extension-apply', { cwd: root, root, json: true, profile: 'dev', plan: planFile })
    const lock = await readFile(join(root, 'config', 'extensions.lock.yaml'), 'utf8')
    expect(lock).toContain('example.customer')
    await runCommand('extension-disable', { cwd: root, root, json: true, profile: 'dev', id: 'example.customer', target: 'portal' })
    await runCommand('extension-uninstall', { cwd: root, root, json: true, profile: 'dev', id: 'example.customer', version: '0.1.0' })
    const desiredAfter = await readFile(join(root, 'config', 'extensions.yaml'), 'utf8')
    expect(desiredAfter).not.toContain('example.customer')
  })
})

  it('rejects unsafe remote Git sources before cloning', async () => {
    const cwd = await temp()
    await writeFile(join(cwd, 'package.json'), '{}\n')
    await expect(runCommand('extension-install', {
      cwd,
      root: cwd,
      json: true,
      profile: 'dev',
      source: 'git+https://example.com/repo.git#main',
      gitHosts: ['github.com']
    })).rejects.toThrow(/Git host is not allowed/)
    await expect(runCommand('extension-install', {
      cwd,
      root: cwd,
      json: true,
      profile: 'dev',
      source: 'git+https://github.com/repo.git',
      gitHosts: ['github.com']
    })).rejects.toThrow(/requires #<ref>/)
  })
