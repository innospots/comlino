/**
 * Purpose- and scope-authorized secret storage.
 *
 * Values are encrypted with AAD; use() decrypts only inside a short callback and
 * wipes the buffer afterwards. Metadata never returns plaintext or ciphertext.
 */
import { randomUUID } from 'node:crypto'
import type { ExecutionContext } from '@comlino/base'
import { AuthCodes } from '@comlino/base'
import { AuthorizationError } from '@comlino/base'
import { CryptoService, type AadParts, type CipherEnvelope } from './crypto.js'

/** Encrypted secret record; never contains plaintext. */
export interface SecretRecord {
  ref: string
  purpose: string
  scopeKey: string
  applicationId: string
  realm: string
  tenantId?: string
  envelope: CipherEnvelope
  /** AAD-bound business record identity; defaults to the generated ref. */
  recordId?: string
  /** AAD-bound value field; defaults to `value` for older records. */
  field?: string
  version: number
  createdAt: Date
  updatedAt: Date
  status: 'active' | 'revoked'
}

/** Persistence port for encrypted secrets. */
export interface SecretStore {
  insert(record: SecretRecord): Promise<void>
  find(ref: string): Promise<SecretRecord | undefined>
  update(record: SecretRecord): Promise<void>
  delete(ref: string): Promise<void>
  listByScope(scopeKey: string): Promise<SecretRecord[]>
}

/** In-memory store used by tests and single-process adapters. */
export class InMemorySecretStore implements SecretStore {
  private readonly records = new Map<string, SecretRecord>()
  async insert(record: SecretRecord): Promise<void> {
    if (this.records.has(record.ref)) throw new Error('Secret ref already exists')
    this.records.set(record.ref, structuredClone(record))
  }
  async find(ref: string): Promise<SecretRecord | undefined> {
    const record = this.records.get(ref)
    return record ? structuredClone(record) : undefined
  }
  async update(record: SecretRecord): Promise<void> {
    if (!this.records.has(record.ref)) throw new Error('Secret ref not found')
    this.records.set(record.ref, structuredClone(record))
  }
  async delete(ref: string): Promise<void> {
    this.records.delete(ref)
  }
  async listByScope(scopeKey: string): Promise<SecretRecord[]> {
    return [...this.records.values()].filter((record) => record.scopeKey === scopeKey).map((record) => structuredClone(record))
  }
}

/** Application/realm/tenant/scope identity for a secret. */
export interface SecretScope {
  applicationId: string
  realm: string
  tenantId?: string
  /** Exact scope key: tenant:t1, workspace:t1:w1, ... */
  scopeKey: string
}

/** Input for creating an encrypted secret reference. */
export interface StoreSecretInput extends SecretScope {
  purpose: string
  value: string | Buffer
  /** Stable business record identity bound into the AAD. */
  recordId?: string
  field?: string
}

/** Caller scope/purpose for a secret callback. */
export interface UseSecretContext extends SecretScope {
  purpose: string
  actorId?: string
  requestId?: string
}

/** Caller identity required to read safe secret metadata. */
export interface SecretMetadataContext extends SecretScope {
  purpose: string
}

/** Safe secret metadata (no plaintext/ciphertext). */
export interface SecretMetadata {
  ref: string
  purpose: string
  configured: true
  version: number
  updatedAt: Date
}

/** Secret store/use/delete audit event. */
export interface SecretAuditEvent {
  action: 'STORE' | 'USE' | 'DELETE'
  ref: string
  purpose: string
  scopeKey: string
  actorId?: string
  requestId?: string
  success: boolean
  errorCode?: string
}

/**
 * Secret lifecycle: authorize purpose + scope, decrypt only inside a callback,
 * and never expose a generic plaintext read API. AAD binds the ciphertext to
 * application/realm/tenant/record/purpose/field.
 */
export class SecretService {
  constructor(
    private readonly crypto: CryptoService,
    private readonly secretStore: SecretStore,
    private readonly onAudit?: (event: SecretAuditEvent) => void | Promise<void>
  ) {}

  async store(input: StoreSecretInput): Promise<string> {
    this.assertScopeInput(input)
    if (!input.purpose) throw new Error('Secret purpose is required')
    if (!input.scopeKey) throw new Error('Secret scope is required')
    const field = normalizeField(input.field)
    const ref = `sec_${randomUUID().replaceAll('-', '')}`
    const now = new Date()
    const record: SecretRecord = {
      ref,
      purpose: input.purpose,
      scopeKey: input.scopeKey,
      applicationId: input.applicationId,
      realm: input.realm,
      tenantId: input.tenantId,
      envelope: this.crypto.encrypt(input.value, this.aad(input, ref, field)),
      recordId: input.recordId ?? ref,
      field,
      version: 1,
      createdAt: now,
      updatedAt: now,
      status: 'active'
    }
    await this.secretStore.insert(record)
    await this.audit({ action: 'STORE', ref, purpose: input.purpose, scopeKey: input.scopeKey, success: true })
    return ref
  }

  /** Replace a secret value, keeping the same business reference. */
  async rotate(ref: string, input: Omit<StoreSecretInput, 'recordId'> & { recordId?: string }): Promise<number> {
    this.assertScopeInput(input)
    const record = await this.requireRecord(ref)
    if (record.status !== 'active') throw new AuthorizationError()
    if (input.purpose !== record.purpose) throw new AuthorizationError()
    this.assertAuthorized(record, input)
    const currentField = record.field ?? 'value'
    if (input.field !== undefined && input.field !== currentField) {
      throw new AuthorizationError()
    }
    if (input.recordId !== undefined && input.recordId !== (record.recordId ?? ref)) {
      throw new AuthorizationError()
    }
    const now = new Date()
    const updated: SecretRecord = {
      ...record,
      envelope: this.crypto.encrypt(input.value, this.aadFromRecord(record, ref)),
      version: record.version + 1,
      updatedAt: now
    }
    await this.secretStore.update(updated)
    await this.audit({ action: 'STORE', ref, purpose: record.purpose, scopeKey: record.scopeKey, success: true })
    return updated.version
  }

  /**
   * Decrypt for a short callback. The plaintext never leaves this method.
   * Callers cannot obtain a generic read API.
   */
  async use<T>(ref: string, context: UseSecretContext, fn: (plaintext: Buffer) => T | Promise<T>): Promise<T> {
    const record = await this.secretStore.find(ref)
    if (!record || record.status !== 'active') {
      await this.audit({
        action: 'USE',
        ref,
        purpose: context.purpose,
        scopeKey: context.scopeKey,
        actorId: context.actorId,
        requestId: context.requestId,
        success: false,
        errorCode: AuthCodes.FORBIDDEN.code
      })
      throw new AuthorizationError()
    }
    if (record.purpose !== context.purpose) {
      await this.audit({
        action: 'USE',
        ref,
        purpose: context.purpose,
        scopeKey: context.scopeKey,
        actorId: context.actorId,
        requestId: context.requestId,
        success: false,
        errorCode: AuthCodes.FORBIDDEN.code
      })
      throw new AuthorizationError()
    }
    this.assertAuthorized(record, context)
    let plaintext: Buffer
    try {
      plaintext = this.crypto.decrypt(record.envelope, this.aadFromRecord(record, ref))
    } catch {
      await this.audit({
        action: 'USE',
        ref,
        purpose: context.purpose,
        scopeKey: context.scopeKey,
        actorId: context.actorId,
        requestId: context.requestId,
        success: false,
        errorCode: 'SECRET_DECRYPT_FAILED'
      })
      throw new Error('Secret could not be decrypted')
    }
    try {
      const result = await fn(plaintext)
      await this.audit({
        action: 'USE',
        ref,
        purpose: record.purpose,
        scopeKey: record.scopeKey,
        actorId: context.actorId,
        requestId: context.requestId,
        success: true
      })
      return result
    } catch (error) {
      await this.audit({
        action: 'USE',
        ref,
        purpose: record.purpose,
        scopeKey: record.scopeKey,
        actorId: context.actorId,
        requestId: context.requestId,
        success: false,
        errorCode: 'SECRET_CALLBACK_FAILED'
      }).catch(() => undefined)
      throw error
    } finally {
      plaintext.fill(0)
    }
  }

  async describe(ref: string, context: SecretMetadataContext): Promise<SecretMetadata | undefined> {
    const record = await this.secretStore.find(ref)
    if (!record) return undefined
    if (record.purpose !== context.purpose) throw new AuthorizationError()
    this.assertAuthorized(record, context)
    return {
      ref: record.ref,
      purpose: record.purpose,
      configured: true,
      version: record.version,
      updatedAt: record.updatedAt
    }
  }

  async delete(ref: string, context: SecretScope & { purpose: string }): Promise<boolean> {
    const record = await this.secretStore.find(ref)
    if (!record) return false
    if (record.purpose !== context.purpose) throw new AuthorizationError()
    this.assertAuthorized(record, context)
    await this.secretStore.delete(ref)
    await this.audit({ action: 'DELETE', ref, purpose: record.purpose, scopeKey: record.scopeKey, success: true })
    return true
  }

  private aad(input: StoreSecretInput, ref: string, field: string): AadParts {
    return {
      applicationId: input.applicationId,
      realm: input.realm,
      tenantId: input.tenantId,
      recordId: input.recordId ?? ref,
      purpose: input.purpose,
      field
    }
  }

  private aadFromRecord(record: SecretRecord, ref: string): AadParts {
    return {
      applicationId: record.applicationId,
      realm: record.realm,
      tenantId: record.tenantId,
      recordId: record.recordId ?? ref,
      purpose: record.purpose,
      field: record.field ?? 'value'
    }
  }

  private assertScopeInput(input: SecretScope): void {
    if (!input.applicationId) throw new Error('Secret applicationId is required')
    if (!input.realm) throw new Error('Secret realm is required')
    if (!input.scopeKey) throw new Error('Secret scope is required')
  }

  private assertAuthorized(record: SecretRecord, context: SecretScope): void {
    if (
      record.applicationId !== context.applicationId ||
      record.realm !== context.realm ||
      record.scopeKey !== context.scopeKey ||
      (record.tenantId ?? undefined) !== (context.tenantId ?? undefined)
    ) {
      throw new AuthorizationError()
    }
  }

  private async requireRecord(ref: string): Promise<SecretRecord> {
    const record = await this.secretStore.find(ref)
    if (!record) throw new AuthorizationError()
    return record
  }

  private async audit(event: SecretAuditEvent): Promise<void> {
    if (this.onAudit) await this.onAudit(event)
  }
}

function normalizeField(value: string | undefined): string {
  if (value === undefined) return 'value'
  if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(value)) throw new Error('Invalid secret field name')
  return value
}

/** Convert an execution context to the secret scope fields. */
export function secretScopeFromExecutionContext(context: ExecutionContext): SecretScope {
  const tenantId = 'tenantId' in context.scope ? context.scope.tenantId : undefined
  const parts: string[] = [context.scope.type]
  if (tenantId) parts.push(tenantId)
  if ('organizationId' in context.scope) parts.push(context.scope.organizationId)
  if ('workspaceId' in context.scope) parts.push(context.scope.workspaceId)
  if ('projectId' in context.scope) parts.push(context.scope.projectId)
  return {
    applicationId: context.applicationId,
    realm: context.realm,
    tenantId,
    scopeKey: parts.join(':')
  }
}
