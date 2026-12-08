import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  ActivationManager,
  ArtifactStore,
  ExtensionInstaller,
  InMemoryActivationStore,
  buildLock,
  createPlan,
  extractArchive,
  loadDesiredState,
  loadLock,
  packExtension,
  resolveExtensions,
  saveDesiredState,
  saveLock,
  setDesired,
  validateExtensionDirectory,
  verifyIntegrity,
  type ExtensionLock,
  type InstalledArtifact
} from '@comlino/extensions'
import type { ExtensionManifest } from '@comlino/extensions'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const manifest = {
  schemaVersion: '1.0',
  id: 'example.customer',
  name: 'CRM Customer',
  version: '1.0.0',
  publisher: 'example',
  license: 'MIT',
  category: 'fullstack',
  targets: ['portal'],
  compatibility: { comlino: '^1.0.0', cordis: '>=4.0.0', pactor: '^1.0.0', databases: ['sqlite', 'mysql', 'postgresql'] },
  dependencies: { extensions: {}, optionalExtensions: {} },
  backend: {
    contributions: './dist/contributions.js',
    components: { shared: './dist/component.js' }
  },
  frontend: { modules: [{ id: 'example.customer-ui', path: './modules/customer', targets: ['portal'] }] },
  persistence: { namespace: 'crm', migrations: './migrations' },
  configuration: { schema: './config/schema.json', defaults: './config/defaults.yaml' },
  lifecycle: { activation: 'restart', preserveData: true }
}

async function fixture(overrides: Record<string, unknown> = {}): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-extension-'))
  dirs.push(root)
  await mkdir(join(root, 'dist'), { recursive: true })
  await mkdir(join(root, 'migrations', 'sqlite'), { recursive: true })
  await mkdir(join(root, 'migrations', 'mysql'), { recursive: true })
  await mkdir(join(root, 'migrations', 'postgresql'), { recursive: true })
  await mkdir(join(root, 'config'), { recursive: true })
  await mkdir(join(root, 'modules', 'customer'), { recursive: true })
  await writeFile(join(root, 'extension.yaml'), `${JSON.stringify({ ...manifest, ...overrides }, null, 2)}\n`)
  await writeFile(join(root, 'package.json'), `${JSON.stringify({ name: 'example-customer', version: (overrides.version as string) ?? '1.0.0', type: 'module' })}\n`)
  await writeFile(
    join(root, 'dist', 'contributions.js'),
    `export function contribute(registrar) {
      registrar.resources([{ code: 'crm.customer:list', labelKey: 'crm.customer.list', scope: 'tenant', targets: ['portal'] }])
      registrar.statusCodes([{ code: 'CRM.FAILED', httpStatus: 422, messageKey: 'crm.failed' }])
      registrar.migrations('./migrations')
    }\n`
  )
  await writeFile(
    join(root, 'dist', 'component.js'),
    `export default function component() { return () => {} }\n`
  )
  await writeFile(join(root, 'migrations', 'sqlite', '001_customer.sql'), 'create table crm_customer (id varchar(36) primary key);\n')
  await writeFile(join(root, 'migrations', 'mysql', '001_customer.sql'), 'create table crm_customer (id varchar(36) primary key);\n')
  await writeFile(join(root, 'migrations', 'postgresql', '001_customer.sql'), 'create table crm_customer (id varchar(36) primary key);\n')
  await writeFile(join(root, 'config', 'schema.json'), JSON.stringify({ type: 'object', properties: { enabled: { type: 'boolean' } } }))
  await writeFile(join(root, 'config', 'defaults.yaml'), 'enabled: true\n')
  await writeFile(join(root, 'modules', 'customer', 'package.json'), JSON.stringify({ name: 'example.customer-ui', version: '1.0.0' }))
  return root
}

function artifactFor(id: string, version: string, dependencies: Record<string, string> = {}): InstalledArtifact {
  const m = {
    ...manifest,
    id,
    version,
    dependencies: { extensions: dependencies },
    persistence: undefined,
    configuration: undefined,
    frontend: undefined
  } as unknown as ExtensionManifest
  return {
    id,
    version,
    digest: `sha256:${createHash('sha256').update(`${id}@${version}`).digest('hex')}`,
    path: `/tmp/${id}/${version}`,
    manifest: m,
    integrity: { schemaVersion: '1.0', algorithm: 'sha256', files: {}, digest: '' },
    installedAt: new Date()
  }
}

describe('extension manifest validation', () => {
  it('validates a complete extension directory', async () => {
    const root = await fixture()
    const result = await validateExtensionDirectory(root)
    expect(result.valid).toBe(true)
    expect(result.manifest.id).toBe('example.customer')
  })

  it('accepts semver union ranges and rejects package modules outside the extension targets', async () => {
    const unionRange = await fixture({
      dependencies: { extensions: { 'example.base': '^1.0.0 || ^2.0.0' } }
    })
    expect((await validateExtensionDirectory(unionRange)).valid).toBe(true)

    const wrongTarget = await fixture({
      frontend: { modules: [{ id: 'example.customer-ui', package: '@example/customer-ui', targets: ['admin'] }] }
    })
    const result = await validateExtensionDirectory(wrongTarget)
    expect(result.valid).toBe(false)
    expect(result.issues.some((issue) => issue.code === 'TARGET_MODULE')).toBe(true)
  })

  it('rejects path traversal, version mismatch and missing files', async () => {
    const traversal = await fixture({
      backend: { contributions: './dist/contributions.js', components: { shared: '../escape.js' } }
    })
    const first = await validateExtensionDirectory(traversal)
    expect(first.valid).toBe(false)
    expect(first.issues.some((issue) => issue.severity === 'error')).toBe(true)

    const mismatch = await fixture({ version: '2.0.0' })
    await writeFile(join(mismatch, 'package.json'), JSON.stringify({ name: 'example-customer', version: '1.0.0', type: 'module' }))
    const second = await validateExtensionDirectory(mismatch)
    expect(second.valid).toBe(false)
    expect(second.issues.some((issue) => issue.code === 'VERSION_MISMATCH')).toBe(true)

    const missing = await fixture({ backend: { contributions: './dist/missing.js', components: { shared: './dist/component.js' } } })
    const third = await validateExtensionDirectory(missing)
    expect(third.issues.some((issue) => issue.code === 'MISSING_FILE')).toBe(true)
  })
})

describe('artifact store', () => {
  it('installs immutably, is idempotent and detects tampering', async () => {
    const root = await fixture()
    const storeRoot = await mkdtemp(join(tmpdir(), 'comlino-store-'))
    dirs.push(storeRoot)
    const store = new ArtifactStore(storeRoot, { allowUnsigned: true })
    const first = await store.commit(await store.stageDirectory(root), (await validateExtensionDirectory(root)).manifest)
    expect(first.digest).toMatch(/^sha256:[0-9a-f]{64}$/)
    const second = await store.commit(await store.stageDirectory(root), (await validateExtensionDirectory(root)).manifest)
    expect(second.digest).toBe(first.digest)
    const list = await store.list('example.customer')
    expect(list).toHaveLength(1)
    await writeFile(join(first.path, 'dist', 'component.js'), 'tampered')
    await expect(verifyIntegrity(first.path)).rejects.toThrow(/integrity|digest/i)
    await expect(store.list()).rejects.toThrow(/integrity|digest/i)
    expect(await store.list(undefined, { strict: false })).toHaveLength(0)
  })

  it('persists acquisition provenance in the artifact metadata', async () => {
    const root = await fixture()
    const storeRoot = await mkdtemp(join(tmpdir(), 'comlino-store-'))
    dirs.push(storeRoot)
    const store = new ArtifactStore(storeRoot, { allowUnsigned: true })
    const source = { type: 'git' as const, uri: 'https://example.test/repo.git', commit: 'a'.repeat(40) }
    const artifact = await store.commit(
      await store.stageDirectory(root),
      (await validateExtensionDirectory(root)).manifest,
      { source }
    )
    expect(artifact.source).toEqual(source)
    expect((await store.find(artifact.id, artifact.version, artifact.digest))?.source).toEqual(source)
  })

  it('rejects artifact coordinates that escape the store root', async () => {
    const storeRoot = await mkdtemp(join(tmpdir(), 'comlino-store-'))
    dirs.push(storeRoot)
    const store = new ArtifactStore(storeRoot, { allowUnsigned: true })
    await expect(store.read('../../escape', '1.0.0')).rejects.toThrow(/Invalid artifact id/)
    await expect(store.remove('example.customer', '1.0.0', '../../escape')).rejects.toThrow(/Invalid artifact digest/)
  })

  it('rejects unsigned artifacts when trust roots are configured', async () => {
    const root = await fixture()
    const storeRoot = await mkdtemp(join(tmpdir(), 'comlino-store-'))
    dirs.push(storeRoot)
    const store = new ArtifactStore(storeRoot, { allowUnsigned: false })
    await expect(
      store.commit(await store.stageDirectory(root), (await validateExtensionDirectory(root)).manifest)
    ).rejects.toThrow(/Unsigned/)
  })
})

describe('packing and extraction', () => {
  it('packs a TGZ, extracts it and verifies integrity', async () => {
    const root = await fixture()
    const output = join(root, 'dist', 'customer.tgz')
    await packExtension(root, output, 'tgz')
    const destination = await mkdtemp(join(tmpdir(), 'comlino-extract-'))
    dirs.push(destination)
    const packageRoot = await extractArchive(output, destination)
    const validation = await validateExtensionDirectory(packageRoot)
    expect(validation.valid).toBe(true)
    await expect(verifyIntegrity(packageRoot)).resolves.toBeTruthy()
  })

  it('rejects unsupported archive formats', async () => {
    const destination = await mkdtemp(join(tmpdir(), 'comlino-extract-'))
    dirs.push(destination)
    await expect(extractArchive('/tmp/nope.rar', destination)).rejects.toThrow(/Unsupported/)
  })
})

describe('dependency resolution', () => {
  const framework = { comlino: '1.2.0', cordis: '4.0.0', database: 'sqlite' as const, target: 'portal' as const }

  it('orders dependencies first and reports optional degradation', () => {
    const base = artifactFor('example.base', '1.0.0')
    const app = artifactFor('example.app', '1.0.0', { 'example.base': '^1.0.0' })
    app.manifest.dependencies = {
      extensions: { 'example.base': '^1.0.0' },
      optionalExtensions: { 'example.optional': '^1.0.0' }
    }
    const desired = {
      schemaVersion: '1.0' as const,
      extensions: {
        'example.app': { version: '1.0.0', targets: { portal: true } }
      }
    }
    const result = resolveExtensions(desired, [app, base], framework)
    expect(result.order.map((entry) => entry.id)).toEqual(['example.base', 'example.app'])
    expect(result.optionalMissing).toEqual([{ id: 'example.optional', range: '^1.0.0', requiredBy: 'example.app' }])
  })

  it('rejects missing and cyclic dependencies', () => {
    const app = artifactFor('example.app', '1.0.0', { 'example.base': '^1.0.0' })
    const desired = {
      schemaVersion: '1.0' as const,
      extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
    }
    expect(() => resolveExtensions(desired, [app], framework)).toThrow(/resolution failed/)
    const a = artifactFor('example.a', '1.0.0', { 'example.b': '^1.0.0' })
    const b = artifactFor('example.b', '1.0.0', { 'example.a': '^1.0.0' })
    const cyclic = {
      schemaVersion: '1.0' as const,
      extensions: {
        'example.a': { version: '1.0.0', targets: { portal: true } },
        'example.b': { version: '1.0.0', targets: { portal: true } }
      }
    }
    expect(() => resolveExtensions(cyclic, [a, b], framework)).toThrow(/cycle/)
  })
})

describe('plan and activation', () => {
  it('writes resolved dependency versions that satisfy the lock schema', async () => {
    const base = artifactFor('example.base', '1.0.0')
    const app = artifactFor('example.app', '1.0.0', { 'example.base': '^1.0.0' })
    const desired = {
      schemaVersion: '1.0' as const,
      extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
    }
    const plan = createPlan({
      desired,
      artifacts: [base, app],
      lock: buildLock([]),
      framework: { comlino: '1.2.0', database: 'sqlite', target: 'portal' }
    })
    expect(plan.nextLock.extensions.find((entry) => entry.id === 'example.app')?.dependencies).toEqual({
      'example.base': '1.0.0'
    })
    const root = await mkdtemp(join(tmpdir(), 'comlino-plan-lock-'))
    dirs.push(root)
    await saveLock(join(root, 'extensions.lock.yaml'), plan.nextLock)
    await expect(loadLock(join(root, 'extensions.lock.yaml'))).resolves.toEqual(plan.nextLock)
  })

  it('records artifact URIs relative to the project so the lock is portable', () => {
    const root = '/srv/apps/demo'
    const artifact = artifactFor('example.app', '1.0.0')
    artifact.path = `${root}/extensions/example.app/1.0.0/abc`
    artifact.source = { type: 'zip', uri: `${root}/artifacts/example.app-1.0.0.zip` }
    const plan = createPlan({
      desired: {
        schemaVersion: '1.0' as const,
        extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
      },
      artifacts: [artifact],
      lock: buildLock([]),
      framework: { comlino: '1.2.0', database: 'sqlite', target: 'portal' },
      root
    })
    // A lock is shared across machines: an absolute path from the machine that
    // produced it is meaningless elsewhere, and leaks local directory layout.
    expect(plan.nextLock.extensions[0]?.source.uri).toBe('artifacts/example.app-1.0.0.zip')
  })

  it('keeps an absolute URI when the artifact lives outside the project', () => {
    const artifact = artifactFor('example.app', '1.0.0')
    artifact.source = { type: 'zip', uri: '/opt/shared/example.app-1.0.0.zip' }
    const plan = createPlan({
      desired: {
        schemaVersion: '1.0' as const,
        extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
      },
      artifacts: [artifact],
      lock: buildLock([]),
      framework: { comlino: '1.2.0', database: 'sqlite', target: 'portal' },
      root: '/srv/apps/demo'
    })
    expect(plan.nextLock.extensions[0]?.source.uri).toBe('/opt/shared/example.app-1.0.0.zip')
  })

  it('uses applied migration ids to decide whether an installed extension needs migration', () => {
    const artifact = artifactFor('example.app', '1.0.0')
    artifact.manifest.persistence = { namespace: 'app', migrations: './migrations' }
    const lock = buildLock([
      {
        id: 'example.app',
        version: '1.0.0',
        digest: artifact.digest,
        source: { type: 'local', uri: artifact.path },
        targets: ['portal'],
        dependencies: {}
      }
    ])
    const input = {
      desired: {
        schemaVersion: '1.0' as const,
        extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
      },
      artifacts: [artifact],
      lock,
      framework: { comlino: '1.2.0', database: 'sqlite' as const, target: 'portal' as const }
    }
    const alreadyApplied = createPlan({
      ...input,
      appliedMigrations: new Set(['example.app:001', 'example.other:001'])
    })
    expect(alreadyApplied.actions.some((action) => action.type === 'MIGRATE')).toBe(false)
    const neverApplied = createPlan({ ...input, appliedMigrations: new Set() })
    expect(neverApplied.actions.some((action) => action.type === 'MIGRATE')).toBe(true)
  })

  it('rebuilds the client when the same version is replaced by another artifact', () => {
    const artifact = artifactFor('example.app', '1.0.0')
    artifact.manifest.frontend = { modules: [] }
    const lock = buildLock([
      {
        id: 'example.app',
        version: '1.0.0',
        digest: `sha256:${'b'.repeat(64)}`,
        source: { type: 'local', uri: '/tmp/old' },
        targets: ['portal'],
        dependencies: {}
      }
    ])
    const plan = createPlan({
      desired: {
        schemaVersion: '1.0',
        extensions: { 'example.app': { version: '1.0.0', targets: { portal: true } } }
      },
      artifacts: [artifact],
      lock,
      framework: { comlino: '1.2.0', database: 'sqlite', target: 'portal' }
    })
    expect(plan.actions.some((action) => action.type === 'REPLACE')).toBe(true)
    expect(plan.actions.some((action) => action.type === 'REBUILD_CLIENT')).toBe(true)
  })

  it('plans install, upgrade and removal without side effects', () => {
    const base = artifactFor('example.base', '1.0.0')
    const app = artifactFor('example.app', '2.0.0')
    const desired = {
      schemaVersion: '1.0' as const,
      extensions: {
        'example.base': { version: '1.0.0', targets: { portal: true } },
        'example.app': { version: '2.0.0', targets: { portal: true } }
      }
    }
    const lock = buildLock([
      {
        id: 'example.app',
        version: '1.0.0',
        digest: 'sha256:old',
        source: { type: 'local', uri: '/tmp/old' },
        targets: ['portal'],
        dependencies: {}
      },
      {
        id: 'example.gone',
        version: '1.0.0',
        digest: 'sha256:gone',
        source: { type: 'local', uri: '/tmp/gone' },
        targets: ['portal'],
        dependencies: {}
      }
    ])
    const plan = createPlan({
      desired,
      artifacts: [base, app],
      lock,
      framework: { comlino: '1.2.0', database: 'sqlite', target: 'portal' }
    })
    expect(plan.actions.some((action) => action.type === 'INSTALL' && action.id === 'example.base')).toBe(true)
    expect(plan.actions.some((action) => action.type === 'UPGRADE' && action.id === 'example.app')).toBe(true)
    expect(plan.actions.some((action) => action.type === 'REMOVE' && action.id === 'example.gone')).toBe(true)
    expect(plan.nextLock.extensions.map((extension) => extension.id)).toEqual(['example.app', 'example.base'])
  })

  it('rejects a tampered next lock at apply time', async () => {
    const root = await fixture()
    const storeRoot = await mkdtemp(join(tmpdir(), 'comlino-store-'))
    dirs.push(storeRoot)
    const store = new ArtifactStore(storeRoot, { allowUnsigned: true })
    const artifact = await store.commit(
      await store.stageDirectory(root),
      (await validateExtensionDirectory(root)).manifest
    )
    const desiredPath = join(root, 'config', 'extensions.yaml')
    const lockPath = join(root, 'config', 'extensions.lock.yaml')
    await saveDesiredState(
      desiredPath,
      setDesired({ schemaVersion: '1.0', extensions: {} }, artifact.id, {
        version: artifact.version,
        targets: { portal: true }
      })
    )
    const installer = new ExtensionInstaller({
      store,
      desiredPath,
      lockPath,
      framework: { comlino: '1.0.0', database: 'sqlite', target: 'portal' }
    })
    const plan = await installer.plan()
    expect(plan.nextLock.extensions).toHaveLength(1)
    const tampered = {
      ...plan,
      nextLock: {
        ...plan.nextLock,
        extensions: [...plan.nextLock.extensions, { ...plan.nextLock.extensions[0]!, id: 'example.other' }]
      }
    }
    await expect(installer.apply(tampered)).rejects.toThrow(/Plan lock does not match/)
    await expect(installer.apply(plan)).resolves.toMatchObject({ actions: plan.actions.length })
  })

  it('runs the activation state machine and blocks unsafe disable', async () => {
    const calls: string[] = []
    const manager = new ActivationManager({
      applicationId: 'app',
      target: 'portal',
      hooks: {
        mount: async ({ id }) => {
          calls.push(`mount:${id}`)
        },
        unmount: async ({ id }) => {
          calls.push(`unmount:${id}`)
        },
        readiness: async () => true
      }
    })
    const base = await manager.activate({ id: 'base', version: '1.0.0', dependencies: [] })
    expect(base.state).toBe('ACTIVE')
    await expect(manager.activate({ id: 'base', version: '2.0.0', dependencies: [] })).rejects.toThrow(/deactivate/)
    const app = await manager.activate({ id: 'app', version: '1.0.0', dependencies: ['base'] })
    expect(app.state).toBe('ACTIVE')
    await expect(manager.deactivate('base', { dependents: ['app'] })).rejects.toThrow(/active dependents/)
    await manager.deactivate('base', { dependents: ['app'], cascade: true })
    expect(manager.get('app')?.state).toBe('DISABLED')
    expect(manager.get('base')?.state).toBe('DISABLED')
    expect(calls).toContain('mount:base')
    expect(calls).toContain('unmount:base')
  })

  it('persists activation records and isolates deployment targets', async () => {
    const store = new InMemoryActivationStore()
    const manager = new ActivationManager({
      applicationId: 'app',
      target: 'portal',
      store
    })
    const record = await manager.activate({ id: 'base', version: '1.0.0', dependencies: [] })
    expect(record.state).toBe('ACTIVE')
    expect(await store.load()).toContainEqual(expect.objectContaining({ id: 'base', state: 'ACTIVE', target: 'portal' }))

    const admin = new ActivationManager({ applicationId: 'app', target: 'admin', store })
    await admin.load()
    expect(admin.get('base')).toBeUndefined()
  })

  it('uses an explicit lease around activation transitions', async () => {
    const events: string[] = []
    const manager = new ActivationManager({
      applicationId: 'app',
      target: 'portal',
      lease: {
        acquire: async (key) => {
          events.push(`acquire:${key}`)
          return true
        },
        release: async (key) => {
          events.push(`release:${key}`)
        }
      }
    })
    await manager.activate({ id: 'leased', version: '1.0.0', dependencies: [] })
    expect(events[0]).toMatch(/^acquire:app:portal:activate:leased/)
    expect(events.at(-1)).toMatch(/^release:app:portal:activate:leased/)
  })

  it('keeps a timed-out drain in DRAINING instead of claiming it is disabled', async () => {
    const manager = new ActivationManager({
      applicationId: 'app',
      target: 'portal',
      drainTimeoutMs: 5,
      hooks: {
        unmount: () => new Promise(() => undefined)
      }
    })
    await manager.activate({ id: 'slow', version: '1.0.0', dependencies: [] })
    await expect(manager.deactivate('slow')).rejects.toThrow(/timed out/)
    expect(manager.get('slow')?.state).toBe('DRAINING')
  })

  it('marks failed activation and releases resources', async () => {
    const manager = new ActivationManager({
      applicationId: 'app',
      target: 'portal',
      hooks: {
        mount: async () => {
          throw new Error('boom')
        },
        unmount: async () => undefined
      }
    })
    const record = await manager.activate({ id: 'bad', version: '1.0.0', dependencies: [] })
    expect(record.state).toBe('FAILED')
    expect(record.error).toContain('boom')
  })
})

describe('desired and lock state', () => {
  it('round-trips desired and lock files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'comlino-state-'))
    dirs.push(root)
    const desiredPath = join(root, 'extensions.yaml')
    const lockPath = join(root, 'extensions.lock.yaml')
    const desired = setDesired({ schemaVersion: '1.0', extensions: {} }, 'example.customer', {
      version: '1.0.0',
      targets: { portal: true }
    })
    await saveDesiredState(desiredPath, desired)
    expect(await loadDesiredState(desiredPath)).toEqual(desired)
    const lock: ExtensionLock = buildLock([
      {
        id: 'example.customer',
        version: '1.0.0',
        digest: `sha256:${'a'.repeat(64)}`,
        source: { type: 'local', uri: '/tmp/x' },
        targets: ['portal'],
        dependencies: {}
      }
    ])
    await saveLock(lockPath, lock)
    expect(await loadLock(lockPath)).toEqual(lock)
  })
})
