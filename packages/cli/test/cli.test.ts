import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runCommand } from '@comlino/cli'
import { explainExtension } from '../src/extensions/explain.js'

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
    expect(existsSync(join(root, 'apps', 'portal', 'config', 'application.yaml'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'config', 'application.dev.yaml'))).toBe(true)
    expect(existsSync(join(root, 'apps', 'portal', 'config', 'application.prod.yaml'))).toBe(true)
    expect(existsSync(join(root, 'config', 'extensions.yaml'))).toBe(true)
    expect(existsSync(join(root, 'database', 'schema', 'sqlite', 'ddl', '001_console_schema.sql'))).toBe(true)
    expect(existsSync(join(root, 'database', 'schema', 'mysql', 'ddl', '002_framework_migration.sql'))).toBe(true)
    expect(existsSync(join(root, 'database', 'schema', 'postgresql', 'dml', '001_console_seed.sql'))).toBe(true)
    expect(existsSync(join(root, 'database', 'schema', 'manifest.json'))).toBe(true)
    const clientMain = await readFile(join(root, 'apps', 'portal', 'src', 'web', 'main.tsx'), 'utf8')
    expect(clientMain).toContain('loadRuntimeCookieNames')
    const app = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'app.ts'), 'utf8')
    expect(app).toContain('createPortalPreset')
    expect(app).toContain("applicationId: config.application.id")
    const main = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'main.ts'), 'utf8')
    expect(main).toContain('createApp')
    const base = await readFile(join(root, 'apps', 'portal', 'config', 'application.yaml'), 'utf8')
    expect(base).toContain('id: demo')
    expect(base).toContain('realm: portal')
    expect(base).toContain('clientRoot: ./dist/web')
    expect(base).toContain('defaultLayout: admin')
    expect(base).not.toContain('profile:')
    const dev = await readFile(join(root, 'apps', 'portal', 'config', 'application.dev.yaml'), 'utf8')
    expect(dev).toContain('profile: dev')
    expect(dev).toContain('driver: sqlite')
    expect(dev).toContain('mode: development')
    const prod = await readFile(join(root, 'apps', 'portal', 'config', 'application.prod.yaml'), 'utf8')
    expect(prod).toContain('profile: prod')
    expect(prod).toContain('driver: mysql')
    expect(prod).toContain('DB_HOST')
    expect(prod).toContain('mode: production')
    expect(prod).toContain('secure: true')
    expect(prod).toContain('pool:')
  })

  it('writes base/dev/prod configs for a service-only skeleton', async () => {
    const cwd = await temp()
    await runCommand('create', { cwd, json: true, profile: 'dev', name: 'service-demo', preset: 'service' })
    const root = join(cwd, 'service-demo')
    const main = await readFile(join(root, 'apps', 'portal', 'src', 'server', 'main.ts'), 'utf8')
    expect(main).toContain("app.hello")
    expect(main).not.toContain('createPortalPreset')
    for (const file of ['application.yaml', 'application.dev.yaml', 'application.prod.yaml']) {
      const config = await readFile(join(root, 'apps', 'portal', 'config', file), 'utf8')
      expect(config).not.toContain('database:')
      expect(config).not.toContain('web:')
    }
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
      join(cwd, 'modules', 'customer', 'src', 'server', 'audit-log', 'repository', 'audit-log.repository.ts'),
      'utf8'
    )
    expect(repository).toContain('BaseRepository')
    expect(repository).toContain("idField: 'auditLogId'")
    expect(repository).toContain("resource: 'acme.customer.audit-log:list'")
    const entity = await readFile(
      join(cwd, 'modules', 'customer', 'src', 'server', 'audit-log', 'domain', 'entity', 'audit-log.entity.ts'),
      'utf8'
    )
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
    expect(existsSync(join(extensionDir, 'src', 'server', 'contributions.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'server', 'component.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'server', 'record', 'component.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'server', 'record', 'service', 'record.service.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'server', 'record', 'endpoint', 'list-records.endpoint.ts'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'client', 'index.tsx'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'client', 'record', 'components', 'record-table.tsx'))).toBe(true)
    expect(existsSync(join(extensionDir, 'resources', 'i18n', 'zh-CN.json'))).toBe(true)
    expect(existsSync(join(extensionDir, 'resources', 'i18n', 'en-US.json'))).toBe(true)
    expect(existsSync(join(extensionDir, 'pactor.module.json'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'pages', 'records.page.yaml'))).toBe(true)
    expect(existsSync(join(extensionDir, 'src', 'pages', 'sitemap.yaml'))).toBe(true)
    expect(existsSync(join(extensionDir, 'module'))).toBe(false)
    expect(existsSync(join(extensionDir, 'resource-catalog.yaml'))).toBe(true)
    const manifest = await readFile(join(extensionDir, 'extension.yaml'), 'utf8')
    expect(manifest).toContain('id: example.customer')
    expect(manifest).toContain('package: example.customer')
    expect(manifest).toContain('./dist/server/contributions.js')
    expect(manifest).not.toContain('path: ./module')
    const moduleDescriptor = JSON.parse(
      await readFile(join(extensionDir, 'pactor.module.json'), 'utf8')
    ) as { id: string; basePath: string; yamlRoot: string; sitemap: string; clientEntry: string }
    expect(moduleDescriptor).toMatchObject({
      id: 'example.customer',
      basePath: '/customer',
      yamlRoot: 'src/pages',
      sitemap: 'sitemap.yaml',
      clientEntry: 'src/client/index.tsx'
    })
    const pkg = JSON.parse(await readFile(join(extensionDir, 'package.json'), 'utf8')) as {
      exports?: Record<string, string>
      devDependencies?: Record<string, string>
      scripts?: Record<string, string>
    }
    expect(pkg.exports?.['./manifest']).toBe('./dist-module/manifest.json')
    expect(pkg.exports?.['./client']).toBe('./dist-module/client/index.js')
    expect(pkg.exports?.['./styles.css']).toBe('./dist-module/client/index.css')
    expect(pkg.scripts?.['build:client']).toBe('pactor module build')
    expect(pkg.scripts?.['build:server']).toBe('tsc -p tsconfig.server.json')
    expect(pkg.scripts?.build).toContain('pnpm build:client')
    expect(pkg.scripts?.build).toContain('pnpm build:server')
    expect(pkg.devDependencies?.['@pactor-app/cli']).toBeDefined()
    const catalog = await readFile(join(extensionDir, 'resource-catalog.yaml'), 'utf8')
    expect(catalog).toContain('catalogId: example.customer')
    const explained = await explainExtension(extensionDir)
    expect(explained.valid).toBe(true)
    expect(explained.extension.id).toBe('example.customer')
    expect(explained.package.name).toBe('example.customer')
    expect(explained.pactor).toMatchObject({
      id: 'example.customer',
      basePath: '/customer',
      yamlRoot: 'src/pages',
      clientEntry: 'src/client/index.tsx'
    })
    expect(explained.resourceCatalog?.resources).toEqual(['customer.record:list'])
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

    const packagePath = join(extensionDir, 'package.json')
    const originalPackage = JSON.parse(await readFile(packagePath, 'utf8')) as Record<string, unknown>
    await writeFile(packagePath, `${JSON.stringify({ ...originalPackage, name: 'wrong-package-name' }, null, 2)}\n`)
    const broken = await explainExtension(extensionDir)
    expect(broken.valid).toBe(false)
    expect(broken.checks.some((check) => check.code === 'MODULE_PACKAGE')).toBe(true)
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
