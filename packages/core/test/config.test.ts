import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ConfigError, ConfigService, deepMerge, expandEnv, loadApplicationConfig } from '@comlino/core/config'

const roots: string[] = []
async function makeRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'comlino-config-'))
  roots.push(root)
  await mkdir(join(root, 'config'), { recursive: true })
  return root
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const base = `schemaVersion: '1.0'
application:
  id: test-app
  realm: portal
  profile: dev
  defaultLocale: zh-CN
  timezone: UTC
server:
  host: 127.0.0.1
  port: 8080
  cors:
    enabled: false
    origins: []
    credentials: false
database:
  driver: sqlite
  connection:
    filename: '\${APP_DATA_DIR}/application.db'
  options:
    journalMode: WAL
    busyTimeoutMs: 5000
logging:
  level: debug
  format: json
security:
  defaultPolicy: deny
  requireAccessDeclaration: true
  csrf: true
  cookie: {secure: false, httpOnly: true, sameSite: lax}
  keyProvider: {type: environment, reference: COMLINO_MASTER_KEY}
  authKeyRef: PORTAL_AUTH_KEY
  masking: true
`

describe('configuration', () => {
  it('loads, expands env and resolves the SQLite path', async () => {
    const root = await makeRoot()
    await writeFile(join(root, 'config', 'application.dev.yaml'), base)
    const config = await loadApplicationConfig({
      root,
      profile: 'dev',
      dataDir: join(root, 'data'),
      env: { ...process.env, COMLINO_MASTER_KEY: 'x' }
    })
    expect(config.application.id).toBe('test-app')
    expect(config.database?.driver).toBe('sqlite')
    if (config.database?.driver === 'sqlite') {
      expect(config.database.connection.filename).toBe(join(root, 'data', 'application.db'))
    }
    expect(Object.isFrozen(config)).toBe(true)
    const service = new ConfigService(config, root, join(root, 'custom-data'))
    expect(service.profile).toBe('dev')
    expect(service.dataDir).toBe(join(root, 'custom-data'))
    expect(service.get('server.port')).toBe(8080)
    expect(() => service.require('missing.key')).toThrow(ConfigError)
  })

  it('rejects missing environment variables instead of using empty strings', async () => {
    expect(() => expandEnv({ value: '${MISSING_VAR_X}' }, {})).toThrow(/MISSING_VAR_X/)
  })

  it('merges objects and replaces arrays', () => {
    expect(deepMerge({ a: 1, nested: { left: true }, list: [1, 2] }, { nested: { right: true }, list: [3] })).toEqual({
      a: 1,
      nested: { left: true, right: true },
      list: [3]
    })
  })

  it('rejects SQLite for test/prod', async () => {
    const root = await makeRoot()
    await writeFile(
      join(root, 'config', 'application.prod.yaml'),
      base.replace('profile: dev', 'profile: prod')
    )
    await expect(
      loadApplicationConfig({ root, profile: 'prod', env: { ...process.env, COMLINO_MASTER_KEY: 'x' } })
    ).rejects.toThrow(/SQLite/)
  })

  it('rejects unknown keys and plaintext secrets', async () => {
    const root = await makeRoot()
    await writeFile(join(root, 'config', 'application.dev.yaml'), `${base}\nunknownKey: true\n`)
    await expect(loadApplicationConfig({ root, profile: 'dev' })).rejects.toThrow(/Invalid application configuration/)
    const root2 = await makeRoot()
    await writeFile(
      join(root2, 'config', 'application.dev.yaml'),
      base.replace("filename: '${APP_DATA_DIR}/application.db'", "filename: 'x.db'\n    password: hunter2")
    )
    await expect(loadApplicationConfig({ root: root2, profile: 'dev' })).rejects.toThrow(/Plaintext secret/)
  })

  it('selects the prod profile from NODE_ENV when no profile is given', async () => {
    // The CLI decides whether to generate schema by checking
    // `NODE_ENV=production || COMLINO_PROFILE=prod`, so the loader must agree.
    // Otherwise a production process silently boots dev settings. Selecting prod
    // is observable here because only a dev config exists: a loader that fell back
    // to `dev` would succeed.
    const root = await makeRoot()
    await writeFile(join(root, 'config', 'application.dev.yaml'), base)
    await expect(
      loadApplicationConfig({ root, env: { NODE_ENV: 'production', COMLINO_MASTER_KEY: 'x' } })
    ).rejects.toThrow(/profile prod/)
    // An explicit profile still wins over NODE_ENV.
    const config = await loadApplicationConfig({
      root,
      profile: 'dev',
      env: { NODE_ENV: 'production', COMLINO_MASTER_KEY: 'x' }
    })
    expect(config.application.profile).toBe('dev')
  })

  it('applies profile overlays and environment overrides', async () => {
    const root = await makeRoot()
    await writeFile(join(root, 'config', 'application.yaml'), base)
    await writeFile(
      join(root, 'config', 'application.dev.yaml'),
      `application:\n  defaultLocale: en-US\nserver:\n  port: 9090\n`
    )
    const config = await loadApplicationConfig({
      root,
      profile: 'dev',
      env: { ...process.env, COMLINO__SERVER__PORT: '9999' }
    })
    expect(config.server?.port).toBe(9999)
    expect(config.application.defaultLocale).toBe('en-US')
  })
})
