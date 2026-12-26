/**
 * Identity service.
 *
 * Registration, password login, sessions, password changes. Passwords
 * and tokens are stored only as hashes/digests; the AuthProvider adapter is exposed
 * for the Service HTTP layer.
 */
import { EMAIL, TEMPORARY_PASSWORD_TTL_MS, loginIdentifiers, normalizeUsername } from '../domain/constant/identity.constants.js'
import { randomUUID } from 'node:crypto'
import {
  AuthCodes,
  AuthenticationError,
  BusinessError,
  ConflictError,
  NotFoundError,
  ValidationError,
  CommonCodes,
  SESSION_RESTRICTIONS,
  type DataScope,
  type ExecutionContext,
  type IdentityOtpChannel,
  type Principal,
  type VerifiedDataScope
} from '@comlino/base'
import { ConsoleCodes } from '../../shared/domain/constant/console.constants.js'
import type { DatabaseService, BoundaryRepository } from '@comlino/core/database'
import type { FilterQuery } from '@mikro-orm/core'
import type { PasswordHasher } from '@comlino/core/security'
import type { TokenService } from '@comlino/core/security'
import {
  ScopeAccessHandler,
  parseCookieHeader,
  resolveCookieNames,
  type AuthProvider,
  type AuthenticationRequest,
  type AuthenticatedIdentity,
  type CookieNameOverrides,
  type CookieNames
} from '@comlino/service'
import type { IdentityEntitySet } from '../domain/types/index.js'
import type { SafeUser, SafeUserProfile } from '../domain/types/safe-user.types.js'
import type { UserBase, CredentialBase, SessionBase } from '../domain/entity/index.js'
import { toSafeUser } from '../domain/mapper/safe-user.mapper.js'
import { IdentityRegistrationService } from './identity-registration.service.js'
import type { RegistrationInput, RegistrationOptions } from './identity-registration.service.js'
import { MembershipEntity, TenantRecord } from '../../tenant/domain/entity/index.js'
import { WorkspaceEntity as ConsoleWorkspaceEntity } from '../../workspace/domain/entity/workspace.entity.js'
import { WorkspaceMemberEntity } from '../../workspace/domain/entity/workspace-member.entity.js'
import { ProjectEntity as ConsoleProjectEntity } from '../../project/domain/entity/project.entity.js'

export type { SafeUser, SafeUserProfile } from '../domain/types/safe-user.types.js'
export type { RegistrationInput, RegistrationOptions } from './identity-registration.service.js'

/** Audit event emitted by identity operations. */
export interface IdentityAuditEvent {
  action:
    | 'REGISTER'
    | 'LOGIN'
    | 'LOGIN_FAILED'
    | 'LOGOUT'
    | 'PASSWORD_CHANGED'
    | 'PASSWORD_RESET'
    | 'PASSWORD_RESET_REQUESTED'
    | 'PASSWORD_RESET_COMPLETED'
    | 'REGISTER_OTP_SENT'
    | 'CONTACT_OTP_SENT'
    | 'EMAIL_BOUND'
    | 'PHONE_BOUND'
    | 'USER_DISABLED'
    | 'SCOPE_SELECTED'
    | 'SCOPE_DENIED'
  success: boolean
  code: string
  userId?: string
  username?: string
  /** OTP delivery channel for verification-related audit events. */
  channel?: IdentityOtpChannel
  /** Actor for administrator-initiated password resets. */
  actorId?: string
  /** Target user for administrator-initiated password resets. */
  targetId?: string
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
  /** Lifetime of administrator-generated temporary passwords; defaults to 7 days. */
  temporaryPasswordTtlMs?: number
  /** Optional cookie-name overrides; defaults preserve `comlino_*` names. */
  cookieNames?: CookieNameOverrides
  /** Whether registration/contact binding verification is enabled. */
  verificationEnabled?: boolean
  onAudit?: (event: IdentityAuditEvent) => void | Promise<void>
  /** Called after registration/login; used for personal/single tenant provisioning. */
  onUserReady?: (user: SafeUser) => void | Promise<void>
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
  /** Default data scope stored on the new session (single active tenant or none). */
  dataScope: DataScope
  /** The password was provisioned or reset and must be replaced. */
  passwordChangeRequired: boolean
  /** The password credential expired; only the reset flow is available. */
  passwordExpired: boolean
}

/** Result of an administrator password reset; a generated password is shown once. */
export interface ResetPasswordResult {
  userId: string
  /** True when the server generated the temporary password. */
  generated: boolean
  /** Generated temporary password; omitted when the administrator supplied one. */
  temporaryPassword?: string
  expiresAt: Date
}



function sessionDataScope(session: {
  tenantId?: string
  workspaceId?: string
  projectId?: string
  scopeVersion?: number
}): DataScope {
  const version = session.scopeVersion ?? 0
  if (version < 0) return { level: 'none', version: -1 }
  if (session.tenantId && session.workspaceId && session.projectId) {
    return {
      level: 'project',
      tenantId: session.tenantId,
      workspaceId: session.workspaceId,
      projectId: session.projectId,
      version
    }
  }
  if (session.tenantId && session.workspaceId) {
    return { level: 'workspace', tenantId: session.tenantId, workspaceId: session.workspaceId, version }
  }
  if (session.tenantId) return { level: 'tenant', tenantId: session.tenantId, version }
  return { level: 'none', version }
}

function invalid(field: string, message: string): ValidationError {
  return new ValidationError([{ field, code: 'INVALID', message }], CommonCodes.VALIDATION_FAILED)
}

/**
 * Identity domain: users, password credentials, sessions.
 * Credentials are stored only as Argon2id hashes / keyed digests; plaintext
 * session tokens are returned once and never persisted.
 */
export class IdentityService {
  private readonly options: IdentityServiceOptions
  private readonly db: DatabaseService
  private readonly users: BoundaryRepository<UserBase>
  private readonly credentials: BoundaryRepository<CredentialBase>
  private readonly sessions: BoundaryRepository<SessionBase>
  private readonly memberships: BoundaryRepository<MembershipEntity>
  private readonly cookieNames: CookieNames
  private readonly registration: IdentityRegistrationService
  readonly authProvider: AuthProvider
  readonly scopeAccessHandler: ScopeAccessHandler

  constructor(options: IdentityServiceOptions, db: DatabaseService) {
    this.options = options
    this.db = db
    this.cookieNames = resolveCookieNames(options.cookieNames)
    this.users = db.boundaryRepository(options.entities.user, { applicationId: options.applicationId })
    this.credentials = db.boundaryRepository(options.entities.credential, { applicationId: options.applicationId })
    this.sessions = db.boundaryRepository(options.entities.session, {})
    this.memberships = db.boundaryRepository(MembershipEntity, {})
    this.registration = new IdentityRegistrationService(
      {
        applicationId: options.applicationId,
        realm: options.realm,
        entities: options.entities,
        passwords: options.passwords,
        ...(options.verificationEnabled !== undefined
          ? { verificationEnabled: options.verificationEnabled }
          : {}),
        ...(options.onAudit ? { onAudit: options.onAudit } : {})
      },
      db
    )
    this.scopeAccessHandler = new ScopeAccessHandler(
      {
        findTenant: (tenantId) => this.findTenant(tenantId),
        findMembership: (userId, tenantId) => this.findMembership(userId, tenantId),
        findWorkspace: (tenantId, workspaceId) => this.findWorkspace(tenantId, workspaceId),
        findProject: (tenantId, workspaceId, projectId) => this.findProject(tenantId, workspaceId, projectId),
        findWorkspaceMembership: (userId, tenantId, workspaceId) =>
          this.findWorkspaceMembership(userId, tenantId, workspaceId)
      },
      {
        onDenied: async (event) => {
          await this.audit({
            action: 'SCOPE_DENIED',
            success: false,
            code: 'AUTH.FORBIDDEN',
            userId: event.principalId
          })
        }
      }
    )
    this.authProvider = {
      authenticate: (request) => this.authenticateRequest(request),
      authenticateIdentity: (request) => this.authenticateIdentityRequest(request),
      commitScope: (sessionId, scope) => this.updateSessionScope(sessionId, scope),
      revalidate: (principal) => this.revalidate(principal)
    }
  }

  /** Register a new user and password credential. */
  async register(
    input: RegistrationInput,
    options: RegistrationOptions = {}
  ): Promise<SafeUser> {
    const created = await this.registration.register(input, options)
    await this.options.onUserReady?.(created)
    return created
  }

  /** Verify credentials, create a session and return the plaintext token once. */
  async login(input: { username: string; password: string; ip?: string; userAgent?: string }): Promise<LoginResult> {
    if (typeof input.username !== 'string' || typeof input.password !== 'string') {
      throw new AuthenticationError()
    }
    const loginId = normalizeUsername(input.username)
    let user: UserBase | null = null
    for (const candidate of loginIdentifiers(input.username)) {
      user = await this.users.findOne({ usernameNormalized: candidate })
      if (user) break
    }
    if (!user && EMAIL.test(loginId)) {
      user = await this.users.findOne({ emailNormalized: loginId })
    }
    if (!user || user.status !== 'ACTIVE') {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, username: loginId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    const credential = await this.credentials.findOne({
      userId: user.userId,
      type: 'password',
      identifier: user.usernameNormalized
    })
    if (!credential || credential.status !== 'ACTIVE') {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    // Verify the password before revealing expiry state: an expired credential
    // still proves knowledge of the current password and may enter the reset-only
    // restricted session, while a wrong password must stay a generic 401.
    const valid = await this.options.passwords.verify(credential.secretHash, input.password)
    if (!valid) {
      await this.audit({ action: 'LOGIN_FAILED', success: false, code: AuthCodes.UNAUTHENTICATED.code, userId: user.userId, ip: input.ip, userAgent: input.userAgent })
      throw new AuthenticationError()
    }
    const passwordExpired = this.isCredentialExpired(credential)
    const token = this.options.tokens.createToken(this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000)
    const csrfToken = this.options.tokens.randomToken(24)
    try {
      const result = await this.db.transaction(this.serviceContext(), async () => {
        const memberships = await this.memberships.find(
          { userId: user.userId, status: 'ACTIVE' },
          { limit: 2, orderBy: { joinedAt: 'asc' } }
        )
        const defaultTenantId = memberships.length === 1 ? memberships[0]?.tenantId : undefined
        const dataScope: DataScope = defaultTenantId
          ? { level: 'tenant', tenantId: defaultTenantId, version: 0 }
          : { level: 'none', version: 0 }
        await this.sessions.create({
          userId: user.userId,
          sessionHash: token.digest,
          issuedAt: new Date(),
          expiresAt: token.expiresAt,
          authVersion: 1,
          csrfHash: this.options.tokens.digestToken(csrfToken),
          ip: input.ip,
          userAgent: input.userAgent,
          ...(defaultTenantId ? { tenantId: defaultTenantId } : {}),
          scopeVersion: 0
        })
        await this.users.nativeUpdate({ userId: user.userId }, { lastLoginAt: new Date() })
        if (this.options.passwords.needsRehash(credential.secretHash)) {
          const rehashed = await this.options.passwords.hash(input.password)
          await this.credentials.nativeUpdate({ credentialId: credential.credentialId }, { secretHash: rehashed.hash })
        }
        await this.audit({ action: 'LOGIN', success: true, code: 'OK', userId: user.userId, username: loginId, ip: input.ip, userAgent: input.userAgent })
        return {
          user: toSafeUser((await this.users.findOne({ userId: user.userId })) ?? user, {
            verificationEnabled: this.options.verificationEnabled === true
          }),
          token: token.token,
          csrfToken,
          expiresAt: token.expiresAt,
          scope: this.scopeCeiling(),
          dataScope,
          passwordChangeRequired: user.passwordChangeRequired === true,
          passwordExpired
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
    const session = await this.sessions.findOne({ sessionHash: digest })
    if (!session || session.revokedAt || !(await this.users.findOne({ userId: session.userId }))) return
    await this.sessions.nativeUpdate({ sessionId: session.sessionId }, { revokedAt: new Date() })
    await this.audit({ action: 'LOGOUT', success: true, code: 'OK', userId: session.userId })
  }

  /** Load the safe profile for the authenticated principal. */
  async me(principal: Principal): Promise<SafeUserProfile> {
    const user = await this.users.findOne({ userId: principal.id })
    if (!user || user.status !== 'ACTIVE') throw new NotFoundError()
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password' })
    return {
      ...toSafeUser(user, { verificationEnabled: this.options.verificationEnabled === true }),
      passwordExpired: this.isCredentialExpired(credential)
    }
  }

  /** List sessions for the current user. */
  async listSessions(principal: Principal): Promise<Array<{ id: string; issuedAt: Date; expiresAt: Date; revokedAt?: Date; ip?: string; userAgent?: string }>> {
    const sessions = await this.sessions.find({ userId: principal.id }, { orderBy: { issuedAt: 'desc' } })
    return sessions.map((session) => ({
      id: session.sessionId,
      issuedAt: session.issuedAt,
      expiresAt: session.expiresAt,
      revokedAt: session.revokedAt,
      ip: session.ip,
      userAgent: session.userAgent
    }))
  }

  /** Revoke one session owned by the current user. */
  async revokeSession(principal: Principal, sessionId: string): Promise<boolean> {
    const session = await this.sessions.findOne({ sessionId, userId: principal.id })
    if (!session) throw new NotFoundError()
    if (!session.revokedAt) {
      await this.sessions.nativeUpdate({ sessionId, userId: principal.id }, { revokedAt: new Date() })
    }
    return true
  }

  /** Change the password, clear provisioned/expired state and revoke all sessions. */
  async changePassword(principal: Principal, currentPassword: string, newPassword: string): Promise<void> {
    if (!newPassword || newPassword.length < 8) throw invalid('newPassword', 'password must be at least 8 characters')
    const user = await this.users.findOne({ userId: principal.id })
    if (!user) throw new NotFoundError()
    const credential = await this.credentials.findOne({ userId: principal.id, type: 'password' })
    if (!credential) throw new NotFoundError()
    if (!(await this.options.passwords.verify(credential.secretHash, currentPassword))) {
      throw new AuthenticationError()
    }
    if (newPassword === currentPassword) {
      throw new BusinessError(ConsoleCodes.PASSWORD_UNCHANGED, { field: 'newPassword' })
    }
    const hash = await this.options.passwords.hash(newPassword)
    await this.db.transaction(this.serviceContext(), async () => {
      await this.credentials.nativeUpdate(
        { credentialId: credential.credentialId },
        { secretHash: hash.hash, expiresAt: null }
      )
      await this.users.nativeUpdate({ userId: principal.id }, { passwordChangeRequired: false })
      // Revoke all sessions including the current one: the caller must sign in
      // again with the new password.
      await this.sessions.nativeUpdate({ userId: principal.id, revokedAt: null }, { revokedAt: new Date() })
      await this.audit({
        action: 'PASSWORD_CHANGED',
        success: true,
        code: 'OK',
        userId: principal.id,
        actorId: principal.id
      })
    })
  }

  /**
   * Administrator password reset. Uses the supplied password when provided,
   * otherwise generates a one-time temporary password. Either way the password
   * expires after the configured TTL, marks the user for forced change, revokes
   * every existing session and records an audit event without the secret.
   */
  async resetPassword(
    principal: Principal,
    userId: string,
    input: { password?: string | null } = {}
  ): Promise<ResetPasswordResult> {
    if (principal.id === userId) {
      throw new ConflictError(undefined, { reason: 'cannot reset own password through administrator reset' })
    }
    const user = await this.users.findOne({ userId })
    if (!user) throw new NotFoundError()
    if (user.status !== 'ACTIVE') {
      throw new ConflictError(undefined, { reason: 'cannot reset password for an inactive user' })
    }
    const credential = await this.credentials.findOne({ userId, type: 'password' })
    if (!credential || credential.status !== 'ACTIVE') throw new NotFoundError()
    const supplied = typeof input.password === 'string' && input.password !== '' ? input.password : undefined
    if (supplied !== undefined) {
      if (supplied.length < 8) throw invalid('password', 'password must be at least 8 characters')
      if (supplied.length > 128) throw invalid('password', 'password must be at most 128 characters')
      if (await this.options.passwords.verify(credential.secretHash, supplied)) {
        throw new BusinessError(ConsoleCodes.PASSWORD_UNCHANGED, { field: 'password' })
      }
    }
    const generated = supplied === undefined
    const temporaryPassword = supplied ?? this.options.tokens.randomToken(18)
    const hash = await this.options.passwords.hash(temporaryPassword)
    const expiresAt = new Date(
      Date.now() + (this.options.temporaryPasswordTtlMs ?? TEMPORARY_PASSWORD_TTL_MS)
    )
    await this.db.transaction(this.serviceContext(), async () => {
      await this.credentials.nativeUpdate(
        { credentialId: credential.credentialId },
        { secretHash: hash.hash, expiresAt }
      )
      await this.users.nativeUpdate({ userId }, { passwordChangeRequired: true })
      await this.sessions.nativeUpdate({ userId, revokedAt: null }, { revokedAt: new Date() })
      await this.audit({
        action: 'PASSWORD_RESET',
        success: true,
        code: 'OK',
        userId,
        actorId: principal.id,
        targetId: userId
      })
    })
    return {
      userId,
      generated,
      ...(generated ? { temporaryPassword } : {}),
      expiresAt
    }
  }


  /** List users visible to the caller, optionally limited to one tenant membership. */
  async listUsers(tenantId?: string): Promise<SafeUser[]> {
    const userIds = tenantId
      ? (await this.memberships.find({ tenantId, status: 'ACTIVE' })).map((membership) => membership.userId)
      : undefined
    if (userIds && userIds.length === 0) return []
    const where: FilterQuery<UserBase> = userIds ? { userId: { $in: userIds } } : {}
    const rows = await this.users.find(where, { orderBy: { usernameNormalized: 'asc' } })
    return rows.map((user) =>
      toSafeUser(user, { verificationEnabled: this.options.verificationEnabled === true })
    )
  }

  /** Read one user; a tenant-bound read requires an active membership. */
  async getUser(userId: string, tenantId?: string): Promise<SafeUser> {
    const user = await this.users.findOne({ userId })
    if (!user) throw new NotFoundError()
    if (tenantId) {
      const membership = await this.memberships.findOne({ tenantId, userId, status: 'ACTIVE' })
      if (!membership) throw new NotFoundError()
    }
    return toSafeUser(user, { verificationEnabled: this.options.verificationEnabled === true })
  }

  /** Disable a user and revoke active sessions. */
  async disableUser(principal: Principal, userId: string, tenantId?: string): Promise<void> {
    await this.db.transaction(this.serviceContext(), async () => {
      const user = await this.users.findOne({ userId })
      if (!user) throw new NotFoundError()
      if (user.userId === principal.id) throw new ConflictError(undefined, { reason: 'cannot disable self' })
      if (tenantId) {
        const membership = await this.memberships.findOne({ tenantId, userId, status: 'ACTIVE' })
        if (!membership) throw new NotFoundError()
      }
      await this.users.nativeUpdate({ userId }, { status: 'DISABLED' })
      await this.sessions.nativeUpdate({ userId, revokedAt: null }, { revokedAt: new Date() })
      await this.audit({ action: 'USER_DISABLED', success: true, code: 'OK', userId })
    })
  }

  private async authenticateRequest(request: AuthenticationRequest): Promise<Principal | undefined> {
    return (await this.authenticateIdentityRequest(request))?.principal
  }

  private async authenticateIdentityRequest(request: AuthenticationRequest): Promise<AuthenticatedIdentity | undefined> {
    const authorization = request.headers.authorization
    const bearer = (Array.isArray(authorization) ? authorization[0] : authorization)?.replace(/^Bearer\s+/i, '')
    const cookie = request.headers.cookie
    const cookieValue = Array.isArray(cookie) ? cookie[0] : cookie
    const sessionFromCookie = parseCookieHeader(cookieValue)[this.cookieNames.session]
    const token = bearer ?? sessionFromCookie
    if (!token) return undefined
    const digest = this.options.tokens.digestToken(token)
    const session = await this.sessions.findOne({ sessionHash: digest })
    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return undefined
    const user = await this.users.findOne({ userId: session.userId })
    if (!user || user.status !== 'ACTIVE') return undefined
    const credential = await this.credentials.findOne({ userId: user.userId, type: 'password' })
    const restricted =
      user.passwordChangeRequired === true || this.isCredentialExpired(credential)
    return {
      principal: {
        id: user.userId,
        kind: 'user',
        realm: this.options.realm,
        displayName: user.displayName,
        scopeKey: this.scopeCeiling()
      },
      session: {
        id: session.sessionId,
        dataScope: sessionDataScope(session),
        ...(restricted
          ? { restrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED] }
          : {})
      }
    }
  }

  /** True when a credential has an explicit expiry and it has passed. */
  private isCredentialExpired(credential: { expiresAt?: Date | null } | null | undefined): boolean {
    return (
      credential?.expiresAt !== undefined &&
      credential.expiresAt !== null &&
      credential.expiresAt.getTime() <= Date.now()
    )
  }

  /** Persist the verified data scope on the session; returns the new version. */
  async updateSessionScope(sessionId: string, scope: VerifiedDataScope): Promise<{ version: number }> {
    return this.db.transaction(this.serviceContext(), async () => {
      const session = await this.sessions.findOne({ sessionId })
      if (!session || session.revokedAt) throw new NotFoundError()
      const current = session.scopeVersion ?? 0
      const unchanged =
        session.tenantId === scope.tenantId &&
        (session.workspaceId ?? undefined) === scope.workspaceId &&
        (session.projectId ?? undefined) === scope.projectId
      if (unchanged) return { version: current < 0 ? 0 : current }
      const next = (current < 0 ? 0 : current) + 1
      await this.sessions.nativeUpdate(
        { sessionId },
        {
          tenantId: scope.tenantId,
          workspaceId: scope.workspaceId ?? null,
          projectId: scope.projectId ?? null,
          scopeVersion: next,
          scopeUpdatedAt: new Date()
        }
      )
      await this.audit({
        action: 'SCOPE_SELECTED',
        success: true,
        code: 'OK',
        userId: session.userId
      })
      return { version: next }
    })
  }

  private async findTenant(tenantId: string): Promise<{ status: string } | undefined> {
    try {
      const row = await this.db
        .boundaryRepository(TenantRecord, { applicationId: this.options.applicationId })
        .findOne({ tenantId })
      return row ? { status: row.status } : undefined
    } catch {
      return undefined
    }
  }

  private async findMembership(userId: string, tenantId: string): Promise<{ id: string; status: string } | undefined> {
    const row = await this.memberships.findOne({ tenantId, userId })
    return row ? { id: row.membershipId, status: row.status } : undefined
  }

  private async findWorkspace(tenantId: string, workspaceId: string): Promise<{ status: string } | undefined> {
    try {
      const row = await this.db
        .boundaryRepository(ConsoleWorkspaceEntity, { tenantId })
        .findOne({ workspaceId, tenantId })
      return row ? { status: row.status } : undefined
    } catch {
      return undefined
    }
  }

  private async findProject(
    tenantId: string,
    workspaceId: string,
    projectId: string
  ): Promise<{ status: string } | undefined> {
    try {
      const row = await this.db
        .boundaryRepository(ConsoleProjectEntity, { tenantId, workspaceId })
        .findOne({ projectId, tenantId, workspaceId })
      return row ? { status: row.status } : undefined
    } catch {
      return undefined
    }
  }

  private async findWorkspaceMembership(
    userId: string,
    tenantId: string,
    workspaceId: string
  ): Promise<{ id: string } | undefined> {
    try {
      const row = await this.db
        .boundaryRepository(WorkspaceMemberEntity, { tenantId, workspaceId })
        .findOne({ tenantId, workspaceId, userId })
      return row ? { id: row.workspaceMemberId } : undefined
    } catch {
      return undefined
    }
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
   * - an explicit `authorization` credential: it is not an ambient
   *   browser credential, so a cross-site page cannot attach it.
   */
  async verifyCsrf(headers: Record<string, string | string[] | undefined> = {}): Promise<boolean> {
    const header = (name: string): string | undefined => {
      const value = headers[name]
      return Array.isArray(value) ? value[0] : value
    }
    if (header('authorization')) return true

    const cookieValue = header('cookie')
    const sessionToken = parseCookieHeader(cookieValue)[this.cookieNames.session]
    if (!sessionToken) return true

    const session = await this.sessions.findOne({ sessionHash: this.options.tokens.digestToken(sessionToken) })
    const sessionUser = session ? await this.users.findOne({ userId: session.userId }) : null
    // No live session behind the cookie: there is no authority to protect, and
    // the route itself will answer 401 (or clear the cookies, for logout).
    // Denying here would make it impossible to recover from a stale cookie.
    if (!session || !sessionUser || session.revokedAt || session.expiresAt.getTime() <= Date.now()) return true
    if (!session.csrfHash) return false

    const provided = header('x-comlino-csrf')
    if (!provided) return false
    return this.options.tokens.verifyToken(provided, session.csrfHash)
  }

  private async revalidate(principal: Principal): Promise<boolean> {
    if (principal.kind !== 'user') return true
    const user = await this.users.findOne({ userId: principal.id })
    return !!user && user.status === 'ACTIVE'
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
