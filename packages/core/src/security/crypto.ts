/**
 * Authenticated encryption, key providers and keyed digests.
 *
 * AES-256-GCM envelopes bind AAD to application/realm/tenant/record/purpose/field
 * and record key identity for rotation. Missing keys or unknown versions fail closed.
 */
import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual, createHash, createHmac } from 'node:crypto'

/** Stable AAD parts; bound to application, realm, purpose and record identity. */
export interface AadParts {
  applicationId: string
  realm: string
  tenantId?: string
  recordId?: string
  purpose: string
  field: string
}

/** One versioned AES-256 key. */
export interface KeyMaterial {
  keyId: string
  version: number
  /** 32-byte AES-256 key. */
  key: Buffer
  status: 'active' | 'retired'
}

/** Key lookup port for active/retired encryption keys. */
export interface KeyProvider {
  active(): KeyMaterial
  find(keyId: string, version: number): KeyMaterial | undefined
  list(): ReadonlyArray<Pick<KeyMaterial, 'keyId' | 'version' | 'status'>>
}

const BASE64_KEY = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

/** Decode a base64 key material string and reject malformed input. */
export function decodeBase64Key(label: string, encoded: string): Buffer {
  if (!encoded || !BASE64_KEY.test(encoded)) throw new Error(`${label} must be valid base64`)
  return Buffer.from(encoded, 'base64')
}

/** Static provider for tests and single-key deployments. */
export class StaticKeyProvider implements KeyProvider {
  private readonly keys: KeyMaterial[]
  private readonly activeVersion: { keyId: string; version: number }

  constructor(keys: KeyMaterial[], active?: { keyId: string; version: number }) {
    if (keys.length === 0) throw new Error('At least one key is required')
    this.keys = keys.map((key) => {
      if (key.key.length !== 32) throw new Error('AES-256 keys must be 32 bytes')
      return { ...key, key: Buffer.from(key.key) }
    })
    const activeKey = active ? this.keys.find((key) => key.keyId === active.keyId && key.version === active.version) : this.keys.find((key) => key.status === 'active')
    if (!activeKey) throw new Error('Active key not found')
    this.activeVersion = { keyId: activeKey.keyId, version: activeKey.version }
  }

  active(): KeyMaterial {
    return this.find(this.activeVersion.keyId, this.activeVersion.version)!
  }

  find(keyId: string, version: number): KeyMaterial | undefined {
    return this.keys.find((key) => key.keyId === keyId && key.version === version)
  }

  list(): ReadonlyArray<Pick<KeyMaterial, 'keyId' | 'version' | 'status'>> {
    return this.keys.map(({ keyId, version, status }) => ({ keyId, version, status }))
  }
}

/**
 * Environment key provider. The reference points to a base64-encoded 32-byte
 * key; `_VERSION` and `_KEY_ID` are optional. Missing/invalid keys fail closed.
 */
export class EnvironmentKeyProvider implements KeyProvider {
  private readonly material: KeyMaterial
  constructor(reference: string, env: NodeJS.ProcessEnv = process.env) {
    const encoded = env[reference]
    if (!encoded) throw new Error(`Missing master key environment variable ${reference}`)
    const key = decodeBase64Key(`Master key ${reference}`, encoded)
    if (key.length !== 32) throw new Error(`Master key ${reference} must decode to 32 bytes`)
    const keyId = env[`${reference}_KEY_ID`] ?? reference
    const version = Number(env[`${reference}_VERSION`] ?? '1')
    if (!keyId) throw new Error(`Master key ${reference} requires a key id`)
    if (!Number.isInteger(version) || version < 1) {
      throw new Error(`Master key ${reference}_VERSION must be a positive integer`)
    }
    this.material = {
      keyId,
      version,
      key,
      status: 'active'
    }
  }
  active(): KeyMaterial {
    return this.material
  }
  find(keyId: string, version: number): KeyMaterial | undefined {
    return this.material.keyId === keyId && this.material.version === version ? this.material : undefined
  }
  list(): ReadonlyArray<Pick<KeyMaterial, 'keyId' | 'version' | 'status'>> {
    return [{ keyId: this.material.keyId, version: this.material.version, status: 'active' }]
  }
}

/** Versioned authenticated-encryption envelope. */
export interface CipherEnvelope {
  algorithm: 'aes-256-gcm'
  keyId: string
  keyVersion: number
  /** base64url 96-bit nonce. */
  iv: string
  /** base64url ciphertext. */
  ciphertext: string
  /** base64url 128-bit authentication tag. */
  authTag: string
}

const ALGORITHM = 'aes-256-gcm' as const

function b64url(buffer: Buffer): string {
  return buffer.toString('base64url')
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => child !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`
}

/** Canonical AAD encoding: stable sort, no accidental field reordering. */
export function encodeAad(parts: AadParts): Buffer {
  return Buffer.from(
    canonicalJson({
      applicationId: parts.applicationId,
      realm: parts.realm,
      tenantId: parts.tenantId ?? null,
      recordId: parts.recordId ?? null,
      purpose: parts.purpose,
      field: parts.field
    }),
    'utf8'
  )
}

/**
 * AES-256-GCM authenticated encryption. Every envelope records key identity so
 * rotation can decrypt old versions while new writes use the active key.
 */
export class CryptoService {
  constructor(private readonly keys: KeyProvider) {}

  encrypt(plaintext: string | Buffer, aad: AadParts): CipherEnvelope {
    const key = this.keys.active()
    const iv = randomBytes(12)
    const cipher = createCipheriv(ALGORITHM, key.key, iv, { authTagLength: 16 })
    cipher.setAAD(encodeAad(aad))
    const ciphertext = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()])
    return {
      algorithm: ALGORITHM,
      keyId: key.keyId,
      keyVersion: key.version,
      iv: b64url(iv),
      ciphertext: b64url(ciphertext),
      authTag: b64url(cipher.getAuthTag())
    }
  }

  decrypt(envelope: CipherEnvelope, aad: AadParts): Buffer {
    if (!envelope || envelope.algorithm !== ALGORITHM) {
      throw new Error('Unsupported cipher envelope')
    }
    if (!Number.isInteger(envelope.keyVersion) || envelope.keyVersion < 1) {
      throw new Error('Invalid key version')
    }
    const key = this.keys.find(envelope.keyId, envelope.keyVersion)
    if (!key) throw new Error('Unknown encryption key version')
    let iv: Buffer
    let tag: Buffer
    let ciphertext: Buffer
    try {
      iv = Buffer.from(envelope.iv, 'base64url')
      tag = Buffer.from(envelope.authTag, 'base64url')
      ciphertext = Buffer.from(envelope.ciphertext, 'base64url')
    } catch {
      throw new Error('Malformed cipher envelope')
    }
    if (iv.length !== 12 || tag.length !== 16) throw new Error('Malformed cipher envelope')
    const decipher = createDecipheriv(ALGORITHM, key.key, iv, { authTagLength: 16 })
    decipher.setAAD(encodeAad(aad))
    decipher.setAuthTag(tag)
    try {
      return Buffer.concat([decipher.update(ciphertext), decipher.final()])
    } catch {
      // Tampered tag, ciphertext or AAD must never yield partial plaintext.
      throw new Error('Authentication failed')
    }
  }

  /** Deterministic, key-versioned digest for verification-only credentials. */
  digest(value: string, purpose: string): string {
    const key = this.keys.active()
    return `v1:${b64url(Buffer.from(key.keyId))}:${key.version}:${this.digestWithKey(key, value, purpose)}`
  }

  verifyDigest(value: string, expected: string, purpose: string): boolean {
    let key = this.keys.active()
    let encoded = expected
    const match = /^v1:([^:]+):(\d+):(.+)$/.exec(expected)
    if (match) {
      try {
        const keyId = Buffer.from(match[1]!, 'base64url').toString('utf8')
        const version = Number(match[2])
        const found = this.keys.find(keyId, version)
        if (!found) return false
        key = found
        encoded = match[3]!
      } catch {
        return false
      }
    }
    const actual = Buffer.from(this.digestWithKey(key, value, purpose))
    const target = Buffer.from(encoded)
    return actual.length === target.length && timingSafeEqual(actual, target)
  }

  private digestWithKey(key: KeyMaterial, value: string, purpose: string): string {
    return createHmac('sha256', key.key).update(`${purpose}\u0000${value}`).digest('base64url')
  }

  /** Public SHA-256 digest used for artifact/file integrity. */
  static sha256(value: Buffer | string): string {
    return createHash('sha256').update(value).digest('hex')
  }
}
