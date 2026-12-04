/**
 * Argon2id password hashing with rehash detection.
 *
 * Hashes are not reversible and are never logged; parameters are calibrated per
 * deployment against OWASP guidance.
 */
import { hash as argonHash, verify as argonVerify, Algorithm } from '@node-rs/argon2'

/** Argon2id cost parameters calibrated per deployment. */
export interface PasswordHashOptions {
  /** Memory cost in KiB. Calibrated per deployment against OWASP guidance. */
  memoryCost?: number
  timeCost?: number
  parallelism?: number
  outputLen?: number
}

/** Argon2id hash plus the parameters used to create it. */
export interface PasswordHash {
  hash: string
  algorithm: 'argon2id'
  parameters: Required<PasswordHashOptions>
}

const DEFAULTS: Required<PasswordHashOptions> = {
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32
}

/**
 * Argon2id password hashing. Hashes are not reversible and are never logged.
 * `needsRehash` allows upgrading parameters on successful login.
 */
export class PasswordHasher {
  private readonly options: Required<PasswordHashOptions>

  constructor(options: PasswordHashOptions = {}) {
    this.options = { ...DEFAULTS, ...options }
  }

  async hash(password: string): Promise<PasswordHash> {
    if (!password || password.length < 8) throw new Error('Password must be at least 8 characters')
    const hash = await argonHash(password, {
      algorithm: Algorithm.Argon2id,
      memoryCost: this.options.memoryCost,
      timeCost: this.options.timeCost,
      parallelism: this.options.parallelism,
      outputLen: this.options.outputLen
    })
    return { hash, algorithm: 'argon2id', parameters: this.options }
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argonVerify(hash, password, { algorithm: Algorithm.Argon2id })
    } catch {
      return false
    }
  }

  /** Conservative detection: rehash when the encoded parameters are lower. */
  needsRehash(hash: string): boolean {
    const match = /\$argon2id\$v=\d+\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hash)
    if (!match) return true
    const memory = Number(match[1])
    const time = Number(match[2])
    const parallelism = Number(match[3])
    return (
      memory < this.options.memoryCost ||
      time < this.options.timeCost ||
      parallelism !== this.options.parallelism
    )
  }
}
