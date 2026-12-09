/**
 * Identity service.
 *
 * Registration, password login, sessions, password changes and API keys. Passwords
 * and tokens are stored only as hashes/digests; the AuthProvider adapter is exposed
 * for the Service HTTP layer.
 */
import { randomUUID } from 'node:crypto'
import {
  AuthCodes,
  AuthenticationError,
  ConflictError,
  NotFoundError,
  ValidationError,
  CommonCodes,
  type ExecutionContext,
  type Principal
} from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { PasswordHasher } from '@comlino/core/security'
import type { TokenService } from '@comlino/core/security'
import type { AuthProvider, AuthenticationRequest } from '@comlino/service'
import type { IdentityEntitySet } from '../domain/entity/index.js'
import { MembershipEntity } from '../../tenant/domain/entity/index.js'

/** Audit event emitted by identity operations. */
export interface IdentityAuditEvent {
  action: 'REGISTER' | 'LOGIN' | 'LOGIN_FAILED' | 'LOGOUT' | 'PASSWORD_CHANGED' | 'API_KEY_CREATED' | 'API_KEY_REVOKED' | 'USER_DISABLED'
  success: boolean
  code: string
  userId?: string
  username?: string
  ip?: string
  userAgent?: string
}

/** Dependencies and token/password policy for identity. */
export interface IdentityServiceOptions {
  applicationId: string
  realm: 'admin' | 'portal'
  entities: IdentityEntitySet
  passwords: PasswordHasher
  tokens: TokenService
  sessionTtlMs?: number
  apiKeyTtlMs?: number
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
  /** Called after registration/login; used for personal/single tenant provisioning. */
  onUserReady?: (user: SafeUser) => void | Promise<void>
}

/** User shape safe to return over HTTP. */
export interface SafeUser {
  id: string
  applicationId: string
  username: string
  displayName: string
  email?: string
  status: string
  locale: string
  timezone: string
  lastLoginAt?: Date
}

/** Session login result; token is returned only once. */
export interface LoginResult {
  user: SafeUser
  token: string
  csrfToken: string
  expiresAt: Date
  /**
   * Maximum scope this session may be authorized in (`scopeKey` form).
   *
   * Returned so a client knows what it may select; the server re-checks it on
   * every request, so this is informational, never a grant.
   */
  scope: string
}

/** API key creation result; token is returned only once. */
export interface ApiKeyResult {
  id: string
  name: string
  /** Plaintext is returned exactly once. */
  token: string
  prefix: string
  expiresAt?: Date
}

const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{2,63}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase()
}

function normalizeEmail(value: string | undefined): string | undefined {
  if (!value) return undefined
  const normalized = value.trim().toLowerCase()
  if (!EMAIL.test(normalized)) {
    throw new ValidationError([{ field: 'email', code: 'INVALID_EMAIL', message: 'invalid email' }], CommonCodes.VALIDATION_FAILED)
  }
  return normalized
}

function invalid(field: string, message: string): ValidationError {
  return new ValidationError([{ field, code: 'INVALID', message }], CommonCodes.VALIDATION_FAILED)
}

/**
 * Identity domain: users, password credentials, sessions and API keys.
 * Credentials are stored only as Argon2id hashes / keyed digests; plaintext
 * session tokens and API keys are returned once and never persisted.
 */
export class IdentityService {
  private readonly options: IdentityServiceOptions
  private readonly db: DatabaseService
  readonly authProvider: AuthProvider

  constructor(options: IdentityServiceOptions, db: DatabaseService) {
    this.options = options
    this.db = db
    this.authProvider = {
      authenticate: (request) => this.authenticateRequest(request),
      revalidate: (principal) => this.revalidate(principal)
    }
  }

  /** Register a new user and password credential. */
  async register(input: {
    username: string
    password: string
    displayName?: string
    email?: string
    locale?: string
    timezone?: string
  }): Promise<SafeUser> {
    if (!USERNAME.test(input.username)) throw invalid('username', 'username must be 3-64 characters')
    if (!input.password || input.password.length < 8) throw invalid('password', 'password must be at least 8 characters')
    const usernameNormalized = normalizeUsername(input.username)
    const emailNormalized = normalizeEmail(input.email)
    const passwordHash = await this.options.passwords.hash(input.password)
    try {
      const created = await this.db.transaction(this.serviceContext(), async (em) => {
        const existing = await em.findOne(this.options.entities.user, {
          applicationId: this.options.applicationId,
          usernameNormalized
        } as never)
        if (existing) throw new ConflictError(undefined, { field: 'username' })
        const user = em.create(this.options.entities.user, {
          applicationId: this.options.applicationId,
          usernameNormalized,
          displayName: input.displayName?.trim() || input.username,
          emailNormalized,
          status: 'ACTIVE',
          locale: input.locale ?? 'zh-CN',
          timezone: input.timezone ?? 'UTC',
          createdBy: 'system',
          updatedBy: 'system'
        } as never)
        em.persist(user)
        const credential = em.create(this.options.entities.credential, {
          applicationId: this.options.applicationId,
          userId: user.userId,
          type: 'password',
          identifier: usernameNormalized,
          secretHash: passwordHash.hash,
          status: 'ACTIVE'
        } as never)
        em.persist(credential)
        await em.flush()
        await this.audit({ action: 'REGISTER', success: true, code: 'OK', userId: user.userId, username: usernameNormalized })
        return this.toSafeUser(user)
      })
      await this.options.onUserReady?.(created)
      return created
    } catch (error) {
      if (error instanceof ConflictError) throw error
      if (/unique|duplicate/i.test((error as Error).message)) throw new ConflictError(undefined, { field: 'username' })
      throw error
    }
  }

  /** Verify credentials, create a session and return the plaintext token once. */
  async login(input: { username: string; password: string; ip?: string; userAgent?: string }): Promise<LoginResult> {
    if (typeof input.username !== 'string' || typeof input.password !== 'string') {
      throw new AuthenticationError()
    }
    const usernameNormalized = normalizeUsername(input.username)
    const user = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.user, { applicationId: this.options.applicationId, usernameNormalized } as never)
    )
    if (!user || user.status !== 'ACTIVE') {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, username: usernameNormalized, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    const credential = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.credential, { applicationId: this.options.applicationId, userId: user.userId, type: 'password', identifier: usernameNormalized } as never)
    )
    if (!credential || credential.status !== 'ACTIVE') {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    if (credential.expiresAt && credential.expiresAt.getTime() <= Date.now()) {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.TOKEN_EXPIRED.code, userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError(AuthCodes.TOKEN_EXPIRED)
    }
    const valid = await this.options.passwords.verify(credential.secretHash, input.password)
    if (!valid) {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    const token = this.options.tokens.createToken(this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000)
    const csrfToken = this.options.tokens.randomToken(24)
    try {
      const result = await this.db.transaction(this.serviceContext(), async (em) => {
        const session = em.create(this.options.entities.session, {
          userId: user.userId,
          sessionHash: token.digest,
          issuedAt: new Date(),
          expiresAt: token.expiresAt,
          authVersion: 1,
          csrfHash: this.options.tokens.digestToken(csrfToken),
          ip: input.ip,
          userAgent: input.userAgent
        } as never)
        em.persist(session)
        const currentUser = await em.findOne(this.options.entities.user, { userId: user.userId } as never)
        if (currentUser) currentUser.lastLoginAt = new Date()
        const currentCredential = await em.findOne(this.options.entities.credential, { credentialId: credential.credentialId } as never)
        if (currentCredential && this.options.passwords.needsRehash(currentCredential.secretHash)) {
          const rehashed = await this.options.passwords.hash(input.password)
          currentCredential.secretHash = rehashed.hash
        }
        await em.flush()
        await this.audit({ action: 'LOGIN', success: true, code: 'OK', userId: user.userId, username: usernameNormalized, ip: input.ip, userAgent: input.userAgent })
        return {
          user: this.toSafeUser((await em.findOne(this.options.entities.user, { userId: user.userId } as never)) ?? user),
          token: token.token,
          csrfToken,
          expiresAt: token.expiresAt,
          scope: this.scopeCeiling()
        }
      })
      await this.options.onUserReady?.(result.user)
      return result
    } catch (error) {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: 'SYSTEM.INTERNAL_ERROR', userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw error
    }
  }

  /** Revoke a session by its plaintext token. */
  async logout(sessionToken: string): Promise<void> {
    const digest = this.options.tokens.digestToken(sessionToken)
    await this.db.withEntityManager(async (em) => {
      const session = await em.findOne(this.options.entities.session, { sessionHash: digest } as never)
      if (!session || session.revokedAt) return
      session.revokedAt = new Date()
      await em.flush()
      await this.audit({ action: 'LOGOUT', success: true, code: 'OK', userId: session.userId })
    })
  }

  /** Load the safe profile for the authenticated principal. */
  async me(principal: Principal): Promise<SafeUser> {
    const user = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.user, { userId: principal.id, applicationId: this.options.applicationId } as never)
    )
    if (!user || user.status !== 'ACTIVE') throw new NotFoundError()
    return this.toSafeUser(user)
  }

  /** List sessions for the current user. */
  async listSessions(principal: Principal): Promise<Array<{ id: string; issuedAt: Date; expiresAt: Date; revokedAt?: Date; ip?: string; userAgent?: string }>> {
    const sessions = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.session, { userId: principal.id } as never, { orderBy: { issuedAt: 'desc' } as never })
    )
    return sessions.map((session) => ({
      id: session.sessionId,
      issuedAt: session.issuedAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      ip: session.ip,
      userAgent: session.userAgent
    }))
  }

  /**
   * List the caller's API keys.
   *
   * Only metadata: the plaintext exists nowhere after creation, and the digest is
   * a bearer-equivalent secret, so it is never returned. The short `prefix` is what
   * lets a person tell two keys apart.
   */
  async listApiKeys(principal: Principal): Promise<
    Array<{ id: string; name: string; prefix: string; createdAt: Date; expiresAt?: Date; lastUsedAt?: Date; revokedAt?: Date }>
  > {
    const keys = await this.db.withEntityManager((em) =>
      em.find(this.options.entities.apiKey, { userId: principal.id } as never, {
        orderBy: { createdAt: 'desc' } as never
      })
    )
    return keys.map((key) => ({
      id: key.apiKeyId,
      name: key.name,
      prefix: key.prefix,
      createdAt: key.createdAt,
      expiresAt: key.expiresAt,
      lastUsedAt: key.lastUsedAt,
      revokedAt: key.revokedAt
    }))
  }

  /** Revoke one session owned by the current user. */
  async revokeSession(principal: Principal, sessionId: string): Promise<boolean> {
    return this.db.withEntityManager(async (em) => {
      const session = await em.findOne(this.options.entities.session, { sessionId, userId: principal.id } as never)
      if (!session) throw new NotFoundError()
      if (!session.revokedAt) {
        session.revokedAt = new Date()
        await em.flush()
      }
      return true
    })
  }

  /** Change the password and revoke all existing sessions. */
  async changePassword(principal: Principal, currentPassword: string, newPassword: string): Promise<void> {
    if (!newPassword || newPassword.length < 8) throw invalid('newPassword', 'password must be at least 8 characters')
    const user = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.user, { userId: principal.id } as never)
    )
    if (!user) throw new NotFoundError()
    const credential = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.credential, { applicationId: this.options.applicationId, userId: principal.id, type: 'password' } as never)
    )
    if (!credential) throw new NotFoundError()
    if (!(await this.options.passwords.verify(credential.secretHash, currentPassword))) {
      throw new AuthenticationError()
    }
    const hash = await this.options.passwords.hash(newPassword)
    await this.db.transaction(this.serviceContext(), async (em) => {
      const managed = await em.findOne(this.options.entities.credential, { credentialId: credential.credentialId } as never)
      if (!managed) throw new NotFoundError()
      managed.secretHash = hash.hash
      await em.flush()
      // Revoke all sessions except the current one is caller-specific; revoke all
      // for safety and require login again.
      const sessions = await em.find(this.options.entities.session, { userId: principal.id, revokedAt: null } as never)
      for (const session of sessions) session.revokedAt = new Date()
      await em.flush()
      await this.audit({ action: 'PASSWORD_CHANGED', success: true, code: 'OK', userId: principal.id })
    })
  }

  /** Create an API key; the plaintext key is returned once. */
  async createApiKey(
    principal: Principal,
    input: { name: string; ttlMs?: number }
  ): Promise<ApiKeyResult> {
    if (!input.name?.trim()) throw invalid('name', 'name is required')
    if (input.ttlMs !== undefined && (!Number.isFinite(input.ttlMs) || input.ttlMs < 1000)) {
      throw invalid('ttlMs', 'ttlMs must be at least 1000 milliseconds')
    }
    const token = `cmk_${this.options.tokens.randomToken(32)}`
    const digest = this.options.tokens.digestToken(token)
    const expiresAt = input.ttlMs ? new Date(Date.now() + input.ttlMs) : undefined
    const key = await this.db.withEntityManager(async (em) => {
      const entity = em.create(this.options.entities.apiKey, {
        userId: principal.id,
        name: input.name.trim(),
        keyHash: digest,
        prefix: token.slice(0, 12),
        expiresAt
      } as never)
      em.persist(entity)
      await em.flush()
      await this.audit({ action: 'API_KEY_CREATED', success: true, code: 'OK', userId: principal.id })
      return entity
    })
    return { id: key.apiKeyId, name: key.name, token, prefix: key.prefix, expiresAt }
  }

  /** Revoke one API key owned by the current user. */
  async revokeApiKey(principal: Principal, id: string): Promise<boolean> {
    return this.db.withEntityManager(async (em) => {
      const key = await em.findOne(this.options.entities.apiKey, { apiKeyId: id, userId: principal.id } as never)
      if (!key) throw new NotFoundError()
      if (!key.revokedAt) {
        key.revokedAt = new Date()
        await em.flush()
        await this.audit({ action: 'API_KEY_REVOKED', success: true, code: 'OK', userId: principal.id })
      }
      return true
    })
  }

  /** List users visible to the caller, optionally limited to one tenant membership. */
  async listUsers(tenantId?: string): Promise<SafeUser[]> {
    return this.db.withEntityManager(async (em) => {
      const userIds = tenantId
        ? (await em.find(MembershipEntity, { tenantId, status: 'ACTIVE' } as never)).map((membership) => membership.userId)
        : undefined
      if (userIds && userIds.length === 0) return []
      const rows = await em.find(
        this.options.entities.user,
        {
          applicationId: this.options.applicationId,
          ...(userIds ? { userId: { $in: userIds } } : {})
        } as never,
        { orderBy: { usernameNormalized: 'asc' } as never }
      )
      return rows.map((user) => this.toSafeUser(user))
    })
  }

  /** Read one user; a tenant-bound read requires an active membership. */
  async getUser(userId: string, tenantId?: string): Promise<SafeUser> {
    return this.db.withEntityManager(async (em) => {
      const user = await em.findOne(this.options.entities.user, {
        userId,
        applicationId: this.options.applicationId
      } as never)
      if (!user) throw new NotFoundError()
      if (tenantId) {
        const membership = await em.findOne(MembershipEntity, { tenantId, userId, status: 'ACTIVE' } as never)
        if (!membership) throw new NotFoundError()
      }
      return this.toSafeUser(user)
    })
  }

  /** Disable a user and revoke active sessions. */
  async disableUser(principal: Principal, userId: string, tenantId?: string): Promise<void> {
    await this.db.transaction(this.serviceContext(), async (em) => {
      const user = await em.findOne(this.options.entities.user, { userId, applicationId: this.options.applicationId } as never)
      if (!user) throw new NotFoundError()
      if (user.userId === principal.id) throw new ConflictError(undefined, { reason: 'cannot disable self' })
      if (tenantId) {
        const membership = await em.findOne(MembershipEntity, { tenantId, userId, status: 'ACTIVE' } as never)
        if (!membership) throw new NotFoundError()
      }
      user.status = 'DISABLED'
      const sessions = await em.find(this.options.entities.session, { userId: userId, revokedAt: null } as never)
      for (const session of sessions) session.revokedAt = new Date()
      await em.flush()
      await this.audit({ action: 'USER_DISABLED', success: true, code: 'OK', userId })
    })
  }

  private async authenticateRequest(request: AuthenticationRequest): Promise<Principal | undefined> {
    const authorization = request.headers.authorization
    const bearer = (Array.isArray(authorization) ? authorization[0] : authorization)?.replace(/^Bearer\s+/i, '')
    const apiKeyHeader = request.headers['x-api-key']
    const apiKey = Array.isArray(apiKeyHeader) ? apiKeyHeader[0] : apiKeyHeader
    const cookie = request.headers.cookie
    const cookieValue = Array.isArray(cookie) ? cookie[0] : cookie
    const sessionFromCookie = cookieValue?.split(';').map((part) => part.trim()).find((part) => part.startsWith('comlino_session='))?.split('=')[1]
    const token = bearer ?? sessionFromCookie
    if (token) {
      const digest = this.options.tokens.digestToken(token)
      const session = await this.db.withEntityManager((em) =>
        em.findOne(this.options.entities.session, { sessionHash: digest } as never)
      )
      if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return undefined
      const user = await this.db.withEntityManager((em) => em.findOne(this.options.entities.user, { userId: session.userId } as never))
      if (!user || user.status !== 'ACTIVE') return undefined
      return {
        id: user.userId,
        kind: 'user',
        realm: this.options.realm,
        displayName: user.displayName,
        scopeKey: this.scopeCeiling()
      }
    }
    if (apiKey) {
      const digest = this.options.tokens.digestToken(apiKey)
      const key = await this.db.withEntityManager((em) => em.findOne(this.options.entities.apiKey, { keyHash: digest } as never))
      if (!key || key.revokedAt || (key.expiresAt && key.expiresAt.getTime() <= Date.now())) return undefined
      const user = await this.db.withEntityManager((em) => em.findOne(this.options.entities.user, { userId: key.userId } as never))
      if (!user || user.status !== 'ACTIVE') return undefined
      return {
        id: user.userId,
        kind: 'user',
        realm: this.options.realm,
        purpose: `api-key:${key.apiKeyId}`,
        scopeKey: this.scopeCeiling()
      }
    }
    return undefined
  }

  /**
   * Maximum scope a session issued by this realm may be authorized in.
   *
   * Admin is an operational identity domain that authorizes at `system`;
   * Portal authorizes at `platform` and, in practice, in a tenant or below.
   * Binding the ceiling to the realm — not to the request — means a Portal token
   * cannot ask to be evaluated at `system`.
   */
  private scopeCeiling(): string {
    return this.options.realm === 'admin' ? 'system' : 'platform'
  }

  /**
   * Double-submit CSRF verification for cookie-authenticated unsafe requests.
   *
   * The login response hands the client a `csrfToken` whose digest is stored on
   * the session. A request that authenticates *only* by the session cookie must
   * echo the token in `x-comlino-csrf`; a cross-site form post cannot read the
   * token, so it cannot replay the cookie.
   *
   * @param headers raw request headers (lower-cased names, as the HTTP adapter
   *                provides them)
   *
   * Exemptions are deliberate:
   * - no session cookie: nothing to protect, the route answers 401 if it needs auth;
   * - an explicit `authorization`/`x-api-key` credential: those are not ambient
   *   browser credentials, so a cross-site page cannot attach them.
   */
  async verifyCsrf(headers: Record<string, string | string[] | undefined> = {}): Promise<boolean> {
    const header = (name: string): string | undefined => {
      const value = headers[name]
      return Array.isArray(value) ? value[0] : value
    }
    if (header('authorization') || header('x-api-key')) return true

    const cookieValue = header('cookie')
    const sessionToken = cookieValue
      ?.split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('comlino_session='))
      ?.slice('comlino_session='.length)
    if (!sessionToken) return true

    const session = await this.db.withEntityManager((em) =>
      em.findOne(this.options.entities.session, { sessionHash: this.options.tokens.digestToken(sessionToken) } as never)
    )
    // No live session behind the cookie: there is no authority to protect, and
    // the route itself will answer 401 (or clear the cookies, for logout).
    // Denying here would make it impossible to recover from a stale cookie.
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return true
    if (!session.csrfHash) return false

    const provided = header('x-comlino-csrf')
    if (!provided) return false
    return this.options.tokens.verifyToken(provided, session.csrfHash)
  }

  private async revalidate(principal: Principal): Promise<boolean> {
    if (principal.kind !== 'user') return true
    const user = await this.db.withEntityManager((em) => em.findOne(this.options.entities.user, { userId: principal.id } as never))
    return !!user && user.status === 'ACTIVE'
  }

  private toSafeUser(user: {
    userId: string
    applicationId: string
    usernameNormalized: string
    displayName: string
    emailNormalized?: string
    status: string
    locale: string
    timezone: string
    lastLoginAt?: Date
  }): SafeUser {
    return {
      id: user.userId,
      applicationId: user.applicationId,
      username: user.usernameNormalized,
      displayName: user.displayName,
      email: user.emailNormalized,
      status: user.status,
      locale: user.locale,
      timezone: user.timezone,
      lastLoginAt: user.lastLoginAt
    }
  }

  private serviceContext(): ExecutionContext {
    const principal: Principal = { id: 'system', kind: 'system', purpose: 'identity' }
    return {
      applicationId: this.options.applicationId,
      realm: this.options.realm,
      requestId: randomUUID(),
      traceId: randomUUID(),
      executionId: randomUUID(),
      principal,
      actor: principal,
      scope: { type: 'system' },
      locale: 'en-US',
      timezone: 'UTC'
    }
  }

  private async audit(event: IdentityAuditEvent): Promise<void> {
    if (this.options.onAudit) await this.options.onAudit(event)
  }
}
