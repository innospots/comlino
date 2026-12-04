/**
 * Security facade: crypto, password hashing, tokens, secrets and masking.
 *
 * Business code uses purpose/scope-authorized secret callbacks; there is no generic
 * plaintext secret read API.
 */
import { Service } from 'cordis'
import type { Context } from 'cordis'
import { EnvironmentKeyProvider, CryptoService, StaticKeyProvider, type KeyProvider } from './crypto.js'
import { PasswordHasher, type PasswordHashOptions } from './password.js'
import { TokenService } from './tokens.js'
import { InMemorySecretStore, SecretService, type SecretAuditEvent, type SecretStore } from './secrets.js'
import { applyFieldPolicy, maskValue, redactSecrets, type MaskingType } from './masking.js'

export * from './crypto.js'
export * from './password.js'
export * from './tokens.js'
export * from './secrets.js'
export * from './masking.js'

/** Security service options; keys/auth keys fail closed when missing. */
export interface SecurityOptions {
  /** Environment variable name for the master key. */
  keyProvider?: { type: 'environment'; reference: string }
  /** Test/single-process inline key (32 bytes base64). */
  staticKey?: { keyId: string; version: number; key: string }
  authKeyRef?: string
  password?: PasswordHashOptions
  secretStore?: SecretStore
  onSecretAudit?: (event: SecretAuditEvent) => void | Promise<void>
  env?: NodeJS.ProcessEnv
}

/**
 * Aggregated security facade. Providers can be replaced at composition time,
 * but plaintext secret reads are never exposed.
 */
export class SecurityService extends Service {
  static provide = 'security'
  readonly crypto: CryptoService
  readonly passwords: PasswordHasher
  readonly tokens: TokenService
  readonly secrets: SecretService
  readonly keyProvider: KeyProvider

  constructor(ctx: Context, options: SecurityOptions) {
    super(ctx, 'security')
    if (options.staticKey) {
      this.keyProvider = new StaticKeyProvider([
        {
          keyId: options.staticKey.keyId,
          version: options.staticKey.version,
          key: Buffer.from(options.staticKey.key, 'base64'),
          status: 'active'
        }
      ])
    } else if (options.keyProvider) {
      this.keyProvider = new EnvironmentKeyProvider(options.keyProvider.reference, options.env)
    } else {
      throw new Error('SecurityService requires a key provider')
    }
    this.crypto = new CryptoService(this.keyProvider)
    this.passwords = new PasswordHasher(options.password)
    const authKey = options.authKeyRef ? (options.env ?? process.env)[options.authKeyRef] : undefined
    if (options.authKeyRef && !authKey) {
      throw new Error(`Missing auth signing key environment variable ${options.authKeyRef}`)
    }
    const signingKey = authKey ? Buffer.from(authKey, 'base64') : this.keyProvider.active().key
    this.tokens = new TokenService(
      signingKey.length >= 32 ? signingKey : Buffer.from(signingKey.toString('utf8').padEnd(32, '0')),
      this.keyProvider.active().key
    )
    this.secrets = new SecretService(this.crypto, options.secretStore ?? new InMemorySecretStore(), options.onSecretAudit)
  }

  mask(value: unknown, type: MaskingType = 'generic'): unknown {
    return maskValue(type, value)
  }

  applyFields<T>(value: T, policy: Readonly<Record<string, 'omit' | 'mask' | 'read'>>): T {
    return applyFieldPolicy(value, policy)
  }

  redact<T>(value: T): T {
    return redactSecrets(value)
  }
}
