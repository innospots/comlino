import { Context } from 'cordis'
import { describe, expect, it } from 'vitest'
import {
  CryptoService,
  InMemorySecretStore,
  PasswordHasher,
  SecretService,
  SecurityService,
  StaticKeyProvider,
  TokenService,
  applyFieldPolicy,
  maskEmail,
  maskPhone,
  redactSecrets
} from '@comlino/core/security'

const key = Buffer.alloc(32, 7)
function crypto() {
  return new CryptoService(
    new StaticKeyProvider([{ keyId: 'master', version: 1, key, status: 'active' }])
  )
}
const aad = {
  applicationId: 'app',
  realm: 'portal',
  tenantId: 't1',
  recordId: 'r1',
  purpose: 'datasource-password',
  field: 'password'
}

describe('crypto', () => {
  it('round-trips AES-256-GCM with a versioned envelope', () => {
    const service = crypto()
    const envelope = service.encrypt('hello', aad)
    expect(envelope.algorithm).toBe('aes-256-gcm')
    expect(envelope.keyVersion).toBe(1)
    expect(service.decrypt(envelope, aad).toString()).toBe('hello')
  })

  it('rejects tampered ciphertext, tag and AAD', () => {
    const service = crypto()
    const envelope = service.encrypt('hello', aad)
    const tamperedTag = { ...envelope, authTag: Buffer.from('x'.repeat(16)).toString('base64url') }
    expect(() => service.decrypt(tamperedTag, aad)).toThrow(/Authentication failed/)
    const tamperedData = { ...envelope, ciphertext: Buffer.from('y'.repeat(5)).toString('base64url') }
    expect(() => service.decrypt(tamperedData, aad)).toThrow(/Authentication failed/)
    expect(() => service.decrypt(envelope, { ...aad, tenantId: 't2' })).toThrow(/Authentication failed/)
    expect(() => service.decrypt({ ...envelope, keyVersion: 99 }, aad)).toThrow(/key version/)
  })

  it('supports key rotation metadata', () => {
    const provider = new StaticKeyProvider([
      { keyId: 'master', version: 1, key, status: 'retired' },
      { keyId: 'master', version: 2, key: Buffer.alloc(32, 9), status: 'active' }
    ])
    const service = new CryptoService(provider)
    const oldService = new CryptoService(
      new StaticKeyProvider([{ keyId: 'master', version: 1, key, status: 'active' }])
    )
    const old = oldService.encrypt('old', aad)
    expect(service.decrypt(old, aad).toString()).toBe('old')
    expect(service.encrypt('new', aad).keyVersion).toBe(2)
    const oldDigest = oldService.digest('token', 'session')
    expect(service.verifyDigest('token', oldDigest, 'session')).toBe(true)
    expect(service.verifyDigest('token', service.digest('token', 'session'), 'session')).toBe(true)
    expect(service.verifyDigest('other', oldDigest, 'session')).toBe(false)
  })
})

describe('password hashing', () => {
  it('hashes with Argon2id and verifies without reusing plaintext', async () => {
    const hasher = new PasswordHasher({ memoryCost: 4096, timeCost: 1, parallelism: 1 })
    const { hash, algorithm } = await hasher.hash('correct horse battery staple')
    expect(algorithm).toBe('argon2id')
    expect(hash).toContain('$argon2id$')
    await expect(hasher.verify(hash, 'correct horse battery staple')).resolves.toBe(true)
    await expect(hasher.verify(hash, 'wrong password')).resolves.toBe(false)
    expect(hasher.needsRehash(hash)).toBe(false)
  })
})

describe('tokens', () => {
  it('creates and verifies opaque session tokens', () => {
    const service = new TokenService(Buffer.alloc(32, 3))
    const pair = service.createToken(60_000)
    expect(pair.digest).not.toContain(pair.token)
    expect(service.verifyToken(pair.token, pair.digest)).toBe(true)
    expect(service.verifyToken(pair.token + 'x', pair.digest)).toBe(false)
  })

  it('signs and verifies short-lived internal tokens', () => {
    const service = new TokenService(Buffer.alloc(32, 3))
    const token = service.sign({ sub: 'u1', realm: 'portal', applicationId: 'app' }, 60)
    const payload = service.verifyAndDecode(token)
    expect(payload.sub).toBe('u1')
    expect(() => service.verifyAndDecode(token.slice(0, -2) + 'xx')).toThrow(/signature/)
    const expired = service.sign({ sub: 'u1', realm: 'portal', applicationId: 'app' }, -1)
    expect(() => service.verifyAndDecode(expired)).toThrow(/expired/)
  })

  it('accepts previous signing and digest keys during rotation', () => {
    const oldKey = Buffer.alloc(32, 4)
    const oldDigestKey = Buffer.alloc(32, 5)
    const old = new TokenService(oldKey, oldDigestKey)
    const pair = old.createToken(60_000)
    const signed = old.sign({ sub: 'u1', realm: 'portal', applicationId: 'app' }, 60)
    const rotated = new TokenService(Buffer.alloc(32, 6), Buffer.alloc(32, 7), {
      verificationKeys: [oldKey],
      digestKeys: [oldDigestKey]
    })
    expect(rotated.verifyToken(pair.token, pair.digest)).toBe(true)
    expect(rotated.verifyAndDecode(signed).sub).toBe('u1')
  })
})

describe('security service keys', () => {
  it('fails closed when the auth key is not a 32-byte base64 value', () => {
    const staticKey = { keyId: 'master', version: 1, key: key.toString('base64') }
    expect(
      () =>
        new SecurityService(new Context(), {
          staticKey,
          authKeyRef: 'AUTH_KEY',
          env: { AUTH_KEY: 'not-a-valid-32-byte-key' }
        })
    ).toThrow(/base64|32 bytes/)
  })

  it('fails closed when the environment key version is not a positive integer', () => {
    const reference = 'COMLINO_TEST_KEY'
    const env = {
      [reference]: key.toString('base64'),
      [`${reference}_VERSION`]: 'not-a-number'
    }
    expect(
      () =>
        new SecurityService(new Context(), {
          keyProvider: { type: 'environment', reference },
          env
        })
    ).toThrow(/VERSION/)
  })
})

describe('masking', () => {
  it('masks email/phone and never returns short strings in full', () => {
    expect(maskEmail('alice@example.com')).toBe('a****@example.com')
    expect(maskPhone('13812345678')).toBe('138****5678')
    expect(maskEmail('a@b.com')).toMatch(/\*/)
  })

  it('applies field policies recursively and always omits secrets', () => {
    const value = {
      name: 'Alice',
      contactEmail: 'alice@example.com',
      apiKey: 'secret',
      nested: { token: 't', note: 'ok' }
    }
    const result = applyFieldPolicy(value, { contactEmail: 'mask' }) as Record<string, unknown>
    expect(result.contactEmail).toBe('a****@example.com')
    expect(result.apiKey).toBeUndefined()
    expect((result.nested as Record<string, unknown>).token).toBeUndefined()
    expect(result.name).toBe('Alice')
    expect(JSON.stringify(redactSecrets(value))).not.toContain('secret')
  })

  it('preserves non-plain objects such as Date instead of flattening them to {}', () => {
    // Rebuilding a Date from its (empty) enumerable properties produced `{}`,
    // which silently destroyed every timestamp in a resource response.
    const created = new Date('2026-01-02T03:04:05.000Z')
    const result = applyFieldPolicy(
      { id: 'x', createdAt: created, nested: { updatedAt: created }, at: 'keep' },
      {}
    ) as Record<string, unknown>
    expect(result.createdAt).toBeInstanceOf(Date)
    expect((result.createdAt as Date).toISOString()).toBe(created.toISOString())
    expect(((result.nested as Record<string, unknown>).updatedAt as Date).toISOString()).toBe(
      created.toISOString()
    )
    // It must also survive JSON serialization with a real value.
    expect(JSON.parse(JSON.stringify(result)).createdAt).toBe('2026-01-02T03:04:05.000Z')
  })

  it('omits secret-named fields unless the route declares them on purpose', () => {
    const value = { id: 'i1', token: 'returned-once', secretHash: 'h' }
    const guarded = applyFieldPolicy(value, {}) as Record<string, unknown>
    expect(guarded.token).toBeUndefined()
    expect(guarded.secretHash).toBeUndefined()

    // A route that mints a credential must be able to hand it over exactly once.
    const exposed = applyFieldPolicy(value, {}, { allowSecretFields: ['token'] }) as Record<string, unknown>
    expect(exposed.token).toBe('returned-once')
    // Everything not named is still filtered.
    expect(exposed.secretHash).toBeUndefined()
  })
})

describe('secret service', () => {
  it('encrypts, describes and uses secrets only within scope/purpose', async () => {
    const store = new InMemorySecretStore()
    const events: string[] = []
    const service = new SecretService(crypto(), store, (event) => {
      events.push(`${event.action}:${event.success}`)
    })
    const scope = { applicationId: 'app', realm: 'portal', tenantId: 't1', scopeKey: 'tenant:t1' }
    const ref = await service.store({ ...scope, purpose: 'datasource-password', value: 'p@ss' })
    expect(ref).toMatch(/^sec_/)
    const metadata = await service.describe(ref, { ...scope, purpose: 'datasource-password' })
    expect(metadata?.configured).toBe(true)
    expect(JSON.stringify(metadata)).not.toContain('p@ss')
    await expect(service.describe(ref, { ...scope, purpose: 'other-purpose' })).rejects.toThrow(/AUTH.FORBIDDEN/)

    const plaintext = await service.use(
      ref,
      { ...scope, purpose: 'datasource-password', actorId: 'u1' },
      (value) => value.toString()
    )
    expect(plaintext).toBe('p@ss')

    await expect(
      service.use(ref, { ...scope, purpose: 'other-purpose' }, (value) => value.toString())
    ).rejects.toThrow(/AUTH.FORBIDDEN/)
    await expect(
      service.use(ref, { ...scope, tenantId: 't2', scopeKey: 'tenant:t2', purpose: 'datasource-password' }, (value) => value.toString())
    ).rejects.toThrow(/AUTH.FORBIDDEN/)
    expect(events).toContain('STORE:true')
    expect(events).toContain('USE:false')
  })

  it('rotates versions and rejects unknown refs', async () => {
    const service = new SecretService(crypto(), new InMemorySecretStore())
    const scope = { applicationId: 'app', realm: 'portal', tenantId: 't1', scopeKey: 'tenant:t1' }
    const ref = await service.store({ ...scope, purpose: 'api-key', value: 'v1' })
    expect(await service.rotate(ref, { ...scope, purpose: 'api-key', value: 'v2' })).toBe(2)
    const value = await service.use(ref, { ...scope, purpose: 'api-key' }, (buffer) => buffer.toString())
    expect(value).toBe('v2')
    await expect(service.use('sec_missing', { ...scope, purpose: 'api-key' }, () => 1)).rejects.toThrow()
  })

  it('binds rotation and deletion to the original purpose and field', async () => {
    const service = new SecretService(crypto(), new InMemorySecretStore())
    const scope = { applicationId: 'app', realm: 'portal', tenantId: 't1', scopeKey: 'tenant:t1' }
    const ref = await service.store({ ...scope, purpose: 'api-key', value: 'v1' })
    await expect(service.rotate(ref, { ...scope, purpose: 'other', value: 'v2' })).rejects.toThrow(/AUTH.FORBIDDEN/)
    await expect(service.rotate(ref, { ...scope, purpose: 'api-key', field: 'other', value: 'v2' })).rejects.toThrow(
      /AUTH.FORBIDDEN/
    )
    expect(await service.rotate(ref, { ...scope, purpose: 'api-key', value: 'v2' })).toBe(2)
    expect(await service.use(ref, { ...scope, purpose: 'api-key' }, (buffer) => buffer.toString())).toBe('v2')
    await expect(service.delete(ref, { ...scope, purpose: 'other' })).rejects.toThrow(/AUTH.FORBIDDEN/)
    expect(await service.delete(ref, { ...scope, purpose: 'api-key' })).toBe(true)
  })

  it('supports a custom AAD-bound field without making the secret undecryptable', async () => {
    const service = new SecretService(crypto(), new InMemorySecretStore())
    const scope = { applicationId: 'app', realm: 'portal', tenantId: 't1', scopeKey: 'tenant:t1' }
    const ref = await service.store({
      ...scope,
      purpose: 'api-key',
      recordId: 'business-record-1',
      field: 'clientSecret',
      value: 'custom'
    })
    expect(await service.use(ref, { ...scope, purpose: 'api-key' }, (buffer) => buffer.toString())).toBe('custom')
    expect(
      await service.rotate(ref, {
        ...scope,
        purpose: 'api-key',
        recordId: 'business-record-1',
        field: 'clientSecret',
        value: 'next'
      })
    ).toBe(2)
    await expect(
      service.rotate(ref, { ...scope, purpose: 'api-key', recordId: 'different-record', value: 'bad' })
    ).rejects.toThrow(/AUTH.FORBIDDEN/)
    expect(await service.use(ref, { ...scope, purpose: 'api-key' }, (buffer) => buffer.toString())).toBe('next')
  })
})
