/**
 * Opaque session/API token and internal HMAC token helpers.
 *
 * Only keyed digests are stored; comparisons are constant-time. This is not a
 * public OAuth/OIDC implementation.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** One-time token and the digest stored server-side. */
export interface TokenPair {
  /** Value returned to the client once. */
  token: string
  /** Digest stored server-side. */
  digest: string
  expiresAt: Date
}

/** Claims carried by a short-lived internal HMAC token. */
export interface TokenPayload {
  sub: string
  realm: string
  applicationId: string
  scopeKey?: string
  sessionId?: string
  iat: number
  exp: number
  [key: string]: unknown
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url')
}

function fromB64url(value: string): Buffer {
  return Buffer.from(value, 'base64url')
}

/**
 * Session/API token helpers. Tokens are high-entropy random values; only a
 * keyed digest is persisted. Internal bearer tokens are HMAC-signed and
 * verified in constant time.
 */
export class TokenService {
  constructor(private readonly signingKey: Buffer, private readonly digestKey: Buffer = signingKey) {
    if (signingKey.length < 32) throw new Error('Signing key must be at least 32 bytes')
  }

  randomToken(bytes = 32): string {
    if (bytes < 16) throw new Error('Token entropy must be at least 16 bytes')
    return randomBytes(bytes).toString('base64url')
  }

  /** Create a token and its storage digest. Plaintext is returned once. */
  createToken(ttlMs: number, now = new Date()): TokenPair {
    const token = this.randomToken()
    return {
      token,
      digest: this.digestToken(token),
      expiresAt: new Date(now.getTime() + ttlMs)
    }
  }

  digestToken(token: string): string {
    return createHmac('sha256', this.digestKey).update(token).digest('base64url')
  }

  verifyToken(token: string, digest: string): boolean {
    const actual = Buffer.from(this.digestToken(token))
    const expected = Buffer.from(digest)
    return actual.length === expected.length && timingSafeEqual(actual, expected)
  }

  /** Sign a short-lived internal bearer token (not a public OAuth JWT). */
  sign(payload: Omit<TokenPayload, 'iat' | 'exp'>, ttlSeconds: number, now = Date.now()): string {
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'comlino.internal' }))
    const body = b64url(
      JSON.stringify({
        ...payload,
        iat: Math.floor(now / 1000),
        exp: Math.floor(now / 1000) + ttlSeconds
      })
    )
    const signature = createHmac('sha256', this.signingKey).update(`${header}.${body}`).digest('base64url')
    return `${header}.${body}.${signature}`
  }

  verifyAndDecode(token: string, now = Date.now()): TokenPayload {
    const parts = token.split('.')
    if (parts.length !== 3) throw new Error('Malformed token')
    const [header, body, signature] = parts as [string, string, string]
    const expected = createHmac('sha256', this.signingKey).update(`${header}.${body}`).digest('base64url')
    const actualBuffer = Buffer.from(signature)
    const expectedBuffer = Buffer.from(expected)
    if (actualBuffer.length !== expectedBuffer.length || !timingSafeEqual(actualBuffer, expectedBuffer)) {
      throw new Error('Invalid token signature')
    }
    let parsedHeader: { alg?: string; typ?: string }
    try {
      parsedHeader = JSON.parse(fromB64url(header).toString('utf8')) as { alg?: string; typ?: string }
    } catch {
      throw new Error('Malformed token header')
    }
    if (parsedHeader.alg !== 'HS256') throw new Error('Unsupported token algorithm')
    let payload: TokenPayload
    try {
      payload = JSON.parse(fromB64url(body).toString('utf8')) as TokenPayload
    } catch {
      throw new Error('Malformed token payload')
    }
    if (!payload.exp || payload.exp * 1000 <= now) throw new Error('Token expired')
    return payload
  }

  static sha256(value: string | Buffer): string {
    return createHash('sha256').update(value).digest('hex')
  }
}
