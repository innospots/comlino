/**
 * Application configuration loader.
 *
 * Pipeline: base YAML -> profile overlay -> environment overrides -> interpolation ->
 * JSON Schema validation -> semantic production guards -> frozen config object.
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormatsImport from 'ajv-formats'
import { parse as parseYaml } from 'yaml'
import type { IdentityOtpCodeFormat, IdentityOtpCodeFormatOverrides, Realm } from '@comlino/base'
import { applicationSchema } from './application.schema.js'
import { resolveCookieNames, type CookieNameOverrides } from './cookie-names.js'

/** Supported deployment profiles. `unit` is for isolated tests; test/prod reject SQLite. */
export type AppProfile = 'dev' | 'unit' | 'test' | 'prod'
/** Supported persistence drivers. */
export type DatabaseDriver = 'sqlite' | 'mysql' | 'postgresql'

/** CORS policy; credentials with wildcard origins is rejected. */
export interface CorsConfig {
  enabled: boolean
  origins: string[]
  methods?: string[]
  allowedHeaders?: string[]
  exposedHeaders?: string[]
  credentials: boolean
  maxAge?: number
}

/** SQLite configuration; used for local development and unit tests. */
export interface SqliteDatabaseConfig {
  driver: 'sqlite'
  connection: { filename: string }
  options: { journalMode: 'WAL' | 'DELETE'; busyTimeoutMs: number }
}

/** MySQL/PostgreSQL connection and pool configuration. */
export interface ServerDatabaseConfig {
  driver: 'mysql' | 'postgresql'
  connection: {
    host: string
    port: number
    database: string
    user: string
    /** Resolved from a secret reference at connection time; never logged. */
    password: string
    tls: boolean
  }
  pool: { max: number; idleTimeoutMs?: number; connectTimeoutMs?: number }
}

/** Discriminated database configuration. */
export type DatabaseConfig = SqliteDatabaseConfig | ServerDatabaseConfig

/** Validated and frozen application configuration. */
export interface ApplicationConfig {
  schemaVersion: '1.0'
  application: {
    id: string
    /** Display name used by the Pactor client brand area. */
    name?: string
    realm: Realm
    profile: AppProfile
    defaultLocale: string
    timezone: string
  }
  server?: {
    host: string
    port: number
    cors: CorsConfig
    trustedProxies?: string[]
  }
  database?: DatabaseConfig
  web?: {
    enabled: boolean
    mode: 'development' | 'production'
    resourceRoot: string
    publicRoot: string
    hmr: boolean
    modules: string[]
    /** Built client bundle root (production static host and SPA fallback). */
    clientRoot?: string
    /** URL prefix for packed-module assets; defaults to `/modules`. */
    moduleAssetsPath?: string
    /** Default layout name sent to the client; defaults to the first layout. */
    defaultLayout?: string
    /** Client login route for anonymous redirects; defaults to `/login`. */
    loginPath?: string
    /** Page id kept reachable while a session must change its password. */
    passwordChangePageId?: string
  }
  logging: {
    level: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
    format: 'pretty' | 'json'
    redact?: string[]
  }
  security?: {
    defaultPolicy: 'deny'
    requireAccessDeclaration: true
    csrf: boolean
    cookie: {
      secure: boolean
      httpOnly: true
      sameSite: 'lax' | 'strict' | 'none'
      /** Optional cookie-name overrides; omitted names use framework defaults. */
      names?: CookieNameOverrides
    }
    /** Header scope selectors are kept for compatibility by default; use 'service-only' to restrict them. */
    scopeHeaders?: 'any' | 'service-only'
    keyProvider: { type: 'environment'; reference: string }
    authKeyRef: string
    masking: true
    otp?: {
      enabled?: boolean
      ttlSeconds?: number
      resendIntervalSeconds?: number
      maxAttempts?: number
      codeFormat?: IdentityOtpCodeFormat
      codeFormats?: IdentityOtpCodeFormatOverrides
    }
  }
  extensionsFile?: string
  lockFile?: string
  /**
   * Immutable artifact store directory, resolved against the application root.
   *
   * The installer and the runtime must agree: `comlino extension install` writes
   * to the workspace root while the app runs from `apps/<realm>`, so a monorepo
   * points this at `../../extensions`. Defaults to `<root>/extensions`.
   */
  extensionsRoot?: string
}

/** Inputs for loading and validating an application configuration. */
export interface ConfigLoadOptions {
  /** Application root; paths in the config file resolve against it. */
  root: string
  profile?: AppProfile
  /** Overrides applied after profile merge, useful for tests and CLI flags. */
  overrides?: Record<string, unknown>
  /** Explicit config files (relative to root). */
  files?: string[]
  env?: NodeJS.ProcessEnv
  /** Allows `${APP_DATA_DIR}` to resolve; defaults to `<root>/data`. */
  dataDir?: string
  /** Reject unknown configuration keys (default true). */
  strict?: boolean
}

/** Configuration loading/validation failure with an optional path. */
export class ConfigError extends Error {
  readonly path?: string
  constructor(message: string, path?: string) {
    super(message)
    this.name = 'ConfigError'
    this.path = path
  }
}

const ajv: any = new (Ajv2020 as any)({ allErrors: true, strict: false })
;(addFormatsImport as unknown as (instance: unknown) => void)(ajv)
const validateApplication = ajv.compile(applicationSchema) as ((data: unknown) => boolean) & { errors?: Array<{ instancePath?: string; message?: string }> }

const ENV_PATTERN = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g

const SECRET_KEYS = new Set([
  'password',
  'secret',
  'token',
  'apikey',
  'apiKey',
  'clientSecret',
  'privateKey',
  'credential'
])

/** Deep merge: objects merge, arrays replace (design 07). */
export function deepMerge<T>(base: T, override: T): T {
  if (Array.isArray(base) || Array.isArray(override)) {
    return structuredClone(override)
  }
  if (isPlainObject(base) && isPlainObject(override)) {
    const result: Record<string, unknown> = { ...base }
    for (const [key, value] of Object.entries(override)) {
      result[key] = key in result ? deepMerge(result[key], value) : structuredClone(value)
    }
    return result as T
  }
  return structuredClone(override)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Expand `${ENV_VAR}` placeholders. Missing variables are a hard error: silent
 * empty strings are a common source of production misconfiguration.
 */
export function expandEnv(
  value: unknown,
  env: NodeJS.ProcessEnv,
  path = '$'
): unknown {
  if (typeof value === 'string') {
    return value.replace(ENV_PATTERN, (_match, name: string) => {
      const resolved = env[name]
      if (resolved === undefined || resolved === '') {
        throw new ConfigError(`Missing environment variable ${name}`, path)
      }
      return resolved
    })
  }
  if (Array.isArray(value)) return value.map((item, index) => expandEnv(item, env, `${path}[${index}]`))
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(value)) {
      result[key] = expandEnv(child, env, `${path}.${key}`)
    }
    return result
  }
  return value
}

/** Apply `COMLINO__section__key` environment overrides. */
export function applyEnvOverrides(
  config: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
  prefix = 'COMLINO__'
): Record<string, unknown> {
  const result = structuredClone(config)
  for (const [name, raw] of Object.entries(env)) {
    if (!name.startsWith(prefix) || raw === undefined) continue
    const segments = name
      .slice(prefix.length)
      .split('__')
      .filter(Boolean)
      .map((segment) =>
        segment
          .toLowerCase()
          .replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase())
      )
    if (segments.length === 0) continue
    let cursor: Record<string, unknown> = result
    for (let index = 0; index < segments.length - 1; index++) {
      const segment = segments[index]!
      const next = cursor[segment]
      if (!isPlainObject(next)) {
        if (next !== undefined) throw new ConfigError(`Environment override ${name} conflicts with a scalar value`)
        cursor[segment] = {}
      }
      cursor = cursor[segment] as Record<string, unknown>
    }
    const last = segments[segments.length - 1]!
    cursor[last] = coerceEnvValue(raw)
  }
  return result
}

function coerceEnvValue(value: string): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  if (value === 'null') return null
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value)
  if (value.startsWith('[') || value.startsWith('{')) {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

async function readYamlFile(path: string): Promise<Record<string, unknown>> {
  let text: string
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    throw new ConfigError(`Cannot read configuration file ${path}`, path)
  }
  let parsed: unknown
  try {
    parsed = parseYaml(text)
  } catch (error) {
    throw new ConfigError(`Invalid YAML in ${path}: ${(error as Error).message}`, path)
  }
  if (!isPlainObject(parsed)) throw new ConfigError(`Configuration file ${path} must contain an object`, path)
  return parsed
}

function collectSecretPaths(value: unknown, path = ''): string[] {
  const found: string[] = []
  if (!isPlainObject(value)) return found
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key
    if (SECRET_KEYS.has(key) && typeof child === 'string' && child.length > 0) {
      // Secret values must be environment placeholders, env var names or
      // explicit secret refs. This check runs before interpolation.
      const isPlaceholder = child.includes('${')
      const isReference = /^[A-Z][A-Z0-9_]*$/.test(child) || child.startsWith('secret://')
      if (!isPlaceholder && !isReference) found.push(childPath)
    }
    found.push(...collectSecretPaths(child, childPath))
  }
  return found
}

function resolveDatabasePaths(config: ApplicationConfig, root: string, dataDir: string): void {
  if (!config.database) return
  if (config.database.driver === 'sqlite') {
    const filename = config.database.connection.filename
    config.database.connection.filename = isAbsolute(filename) ? filename : resolve(root, filename)
  }
}

/**
 * Resolve the profile to load.
 *
 * `COMLINO_PROFILE` is authoritative, but `NODE_ENV=production` must also select
 * `prod`: the CLI already treats the two as equivalent when it decides whether to
 * generate schema at startup, so a config loader that ignored `NODE_ENV` would
 * boot dev settings (no `clientRoot`, schema creation on) in a production
 * process — exactly the split that hid a missing production config.
 */
function resolveProfile(options: ConfigLoadOptions, env: NodeJS.ProcessEnv): AppProfile {
  const explicit = options.profile ?? (env.COMLINO_PROFILE as AppProfile | undefined)
  if (explicit !== undefined) return explicit
  return env.NODE_ENV === 'production' ? 'prod' : 'dev'
}

/**
 * Load and validate an application configuration:
 * base file -> profile overlay -> environment overrides -> schema -> semantics.
 */
export async function loadApplicationConfig(options: ConfigLoadOptions): Promise<ApplicationConfig> {
  const root = resolve(options.root)
  const env = options.env ?? process.env
  const profile = resolveProfile(options, env)
  if (!['dev', 'unit', 'test', 'prod'].includes(profile)) {
    throw new ConfigError(`Unsupported profile: ${profile}`)
  }
  const dataDir = resolve(options.dataDir ?? env.APP_DATA_DIR ?? resolve(root, 'data'))
  const files = options.files ?? defaultConfigFiles(root, profile)
  if (files.length === 0) {
    throw new ConfigError(`No configuration file found under ${root}/config for profile ${profile}`)
  }

  let merged: Record<string, unknown> = {}
  for (const file of files) {
    const absolute = isAbsolute(file) ? file : resolve(root, file)
    if (!existsSync(absolute)) {
      if (options.files) throw new ConfigError(`Configuration file not found: ${absolute}`, absolute)
      continue
    }
    merged = deepMerge(merged, await readYamlFile(absolute))
  }
  if (Object.keys(merged).length === 0) {
    throw new ConfigError(`No configuration file found under ${root}/config`, root)
  }

  const declaredProfile = (merged.application as Record<string, unknown> | undefined)?.profile
  if (typeof declaredProfile === 'string' && declaredProfile !== profile) {
    throw new ConfigError(`Profile mismatch: expected ${profile}, found ${declaredProfile}`)
  }
  const withEnv = expandEnv(merged, { ...env, APP_DATA_DIR: dataDir }, '$') as Record<string, unknown>
  const secretPaths = collectSecretPaths(merged)
  if (secretPaths.length > 0) {
    throw new ConfigError(`Plaintext secret values are not allowed in configuration: ${secretPaths.join(', ')}`)
  }
  const withOverrides = options.overrides
    ? deepMerge(withEnv, options.overrides)
    : withEnv
  const withEnvOverrides = applyEnvOverrides(withOverrides, env)
  withEnvOverrides.application = {
    ...(withEnvOverrides.application as Record<string, unknown>),
    profile
  }
  const configuredDriver = (withEnvOverrides.database as Record<string, unknown> | undefined)?.driver
  if ((profile === 'test' || profile === 'prod') && configuredDriver === 'sqlite') {
    throw new ConfigError('SQLite is not allowed for test/prod profiles')
  }

  const valid = validateApplication(withEnvOverrides)
  if (!valid) {
    const message = (validateApplication.errors ?? [])
      .map((error: { instancePath?: string; message?: string; params?: Record<string, unknown> }) => `${error.instancePath || '$'} ${error.message ?? 'is invalid'}${error.params?.additionalProperty ? ` (${String(error.params.additionalProperty)})` : ''}`)
      .join('; ')
    throw new ConfigError(`Invalid application configuration: ${message}`)
  }

  const config = withEnvOverrides as unknown as ApplicationConfig
  // The profile file must agree with the selected profile (guards misconfiguration).
  if (config.application.profile !== profile) {
    throw new ConfigError(`Profile mismatch: expected ${profile}, found ${config.application.profile}`)
  }
  if ((profile === 'test' || profile === 'prod') && config.database?.driver === 'sqlite') {
    throw new ConfigError('SQLite is not allowed for test/prod profiles')
  }
  if (profile === 'prod' && config.web?.hmr) {
    throw new ConfigError('HMR must be disabled in production')
  }
  if (config.server?.cors?.credentials && config.server.cors.origins.includes('*')) {
    throw new ConfigError('CORS credentials cannot be combined with wildcard origins')
  }
  if (profile === 'prod' && config.security && config.security.cookie.secure !== true) {
    throw new ConfigError('Production cookies must be Secure')
  }
  if (config.security?.cookie?.names) {
    const resolved = resolveCookieNames(config.security.cookie.names)
    if (new Set(Object.values(resolved)).size !== Object.keys(resolved).length) {
      throw new ConfigError(
        'security.cookie.names must resolve to distinct cookie names',
        'security.cookie.names'
      )
    }
  }
  resolveDatabasePaths(config, root, dataDir)
  // Every path in `web` is declared relative to the application root but may
  // point outside it (`../web/dist`, `../../config/extensions.yaml` in a
  // monorepo), so resolve them here rather than in each consumer.
  if (config.web) {
    config.web.resourceRoot = isAbsolute(config.web.resourceRoot)
      ? config.web.resourceRoot
      : resolve(root, config.web.resourceRoot)
    config.web.publicRoot = isAbsolute(config.web.publicRoot)
      ? config.web.publicRoot
      : resolve(root, config.web.publicRoot)
    if (config.web.clientRoot !== undefined) {
      config.web.clientRoot = isAbsolute(config.web.clientRoot)
        ? config.web.clientRoot
        : resolve(root, config.web.clientRoot)
    }
  }
  // Extension paths are declared relative to the application root but may point
  // outside it (`../../config/extensions.yaml` in a monorepo), so they must be
  // resolved here rather than by each consumer.
  if (config.extensionsRoot !== undefined) {
    config.extensionsRoot = isAbsolute(config.extensionsRoot)
      ? config.extensionsRoot
      : resolve(root, config.extensionsRoot)
  }
  if (config.extensionsFile !== undefined) {
    config.extensionsFile = isAbsolute(config.extensionsFile)
      ? config.extensionsFile
      : resolve(root, config.extensionsFile)
  }
  if (config.lockFile !== undefined) {
    config.lockFile = isAbsolute(config.lockFile) ? config.lockFile : resolve(root, config.lockFile)
  }
  return deepFreeze(config)
}

function defaultConfigFiles(root: string, profile: AppProfile): string[] {
  const directory = resolve(root, 'config')
  const base = resolve(directory, 'application.yaml')
  const overlay = resolve(directory, `application.${profile}.yaml`)
  const files: string[] = []
  if (existsSync(base)) files.push(base)
  if (existsSync(overlay)) files.push(overlay)
  if (files.length === 0 && existsSync(resolve(directory, 'application.yml'))) {
    files.push(resolve(directory, 'application.yml'))
  }
  return files
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child)
  }
  return value
}

/** Runtime accessor for validated application configuration. */
export class ConfigService {
  constructor(
    readonly config: ApplicationConfig,
    readonly root: string,
    private readonly dataDirValue: string = resolve(root, 'data')
  ) {}

  get profile(): AppProfile {
    return this.config.application.profile
  }

  get realm(): Realm {
    return this.config.application.realm
  }

  get appId(): string {
    return this.config.application.id
  }

  get dataDir(): string {
    return this.dataDirValue
  }

  get<T>(path: string): T | undefined {
    return path.split('.').reduce<unknown>((current, key) => {
      if (current && typeof current === 'object') return (current as Record<string, unknown>)[key]
      return undefined
    }, this.config) as T | undefined
  }

  require<T>(path: string): T {
    const value = this.get<T>(path)
    if (value === undefined) throw new ConfigError(`Missing configuration value: ${path}`, path)
    return value
  }

  /** Resolve a secret reference to the environment variable name, never its value. */
  secretRef(name: string): string | undefined {
    const value = this.get<string>(name)
    return value && /^[A-Z][A-Z0-9_]*$/.test(value) ? value : undefined
  }
}
