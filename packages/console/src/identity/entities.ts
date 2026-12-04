import { Entity, Index, Property, Unique, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { AdminEntity, BaseEntity, FIELD_LENGTH } from '@comlino/core/database'
import { createEntityId } from '@comlino/core/id'

export type UserStatus = 'ACTIVE' | 'DISABLED' | 'LOCKED'

/** Shared user fields; concrete tables are prefixed per identity realm. */
@Entity({ abstract: true })
export abstract class UserBase extends AdminEntity {
  @Property({ type: 'string', length: 128 })
  usernameNormalized!: string

  @Property({ type: 'string', length: 128 })
  displayName!: string

  @Property({ type: 'string', length: 256, nullable: true })
  emailNormalized?: string

  @Property({ type: 'string', length: 16 })
  status: UserStatus = 'ACTIVE'

  @Property({ type: 'string', length: 16 })
  locale = 'zh-CN'

  @Property({ type: 'string', length: 64 })
  timezone = 'UTC'

  @Property({ type: 'datetime', nullable: true })
  lastLoginAt?: Date
}

@Entity({ tableName: 'adm_user' })
@Unique({ properties: ['applicationId', 'usernameNormalized'] })
export class AdminUserEntity extends UserBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  userId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'usr'
  }

}

@Entity({ tableName: 'ptl_user' })
@Unique({ properties: ['applicationId', 'usernameNormalized'] })
export class PortalUserEntity extends UserBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  userId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'usr'
  }

}

@Entity({ abstract: true })
export abstract class CredentialBase extends BaseEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 32 })
  type: 'password' | 'api_key' = 'password'

  @Property({ type: 'string', length: 256 })
  identifier!: string

  @Property({ type: 'string', length: 512 })
  secretHash!: string

  @Property({ type: 'string', length: 16 })
  status: 'ACTIVE' | 'REVOKED' = 'ACTIVE'

  @Property({ type: 'datetime', nullable: true })
  expiresAt?: Date

  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date
}

@Entity({ tableName: 'adm_credential' })
@Unique({ properties: ['type', 'identifier'] })
export class AdminCredentialEntity extends CredentialBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  credentialId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'crd'
  }

}

@Entity({ tableName: 'ptl_credential' })
@Unique({ properties: ['type', 'identifier'] })
export class PortalCredentialEntity extends CredentialBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  credentialId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'crd'
  }

}

@Entity({ abstract: true })
export abstract class SessionBase extends BaseEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 128 })
  sessionHash!: string

  @Property({ type: 'datetime' })
  issuedAt: Date = new Date()

  @Property({ type: 'datetime' })
  expiresAt!: Date

  @Property({ type: 'datetime', nullable: true })
  revokedAt?: Date

  @Property({ type: 'integer' })
  authVersion = 1

  @Property({ type: 'string', length: 128, nullable: true })
  csrfHash?: string

  @Property({ type: 'string', length: 64, nullable: true })
  ip?: string

  @Property({ type: 'string', length: 256, nullable: true })
  userAgent?: string
}

@Entity({ tableName: 'adm_session' })
@Unique({ properties: ['sessionHash'] })
export class AdminSessionEntity extends SessionBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  sessionId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'ses'
  }

}

@Entity({ tableName: 'ptl_session' })
@Unique({ properties: ['sessionHash'] })
export class PortalSessionEntity extends SessionBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  sessionId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'ses'
  }

}

@Entity({ abstract: true })
export abstract class ApiKeyBase extends BaseEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  userId!: string

  @Property({ type: 'string', length: 128 })
  name!: string

  @Property({ type: 'string', length: 128 })
  keyHash!: string

  @Property({ type: 'string', length: 16 })
  prefix!: string

  @Property({ type: 'json', nullable: true })
  scopes?: string[]

  @Property({ type: 'datetime', nullable: true })
  expiresAt?: Date

  @Property({ type: 'datetime', nullable: true })
  lastUsedAt?: Date

  @Property({ type: 'datetime', nullable: true })
  revokedAt?: Date
}

@Entity({ tableName: 'adm_api_key' })
@Unique({ properties: ['keyHash'] })
export class AdminApiKeyEntity extends ApiKeyBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  apiKeyId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'key'
  }

}

@Entity({ tableName: 'ptl_api_key' })
@Unique({ properties: ['keyHash'] })
export class PortalApiKeyEntity extends ApiKeyBase {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  apiKeyId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'key'
  }

}

export interface IdentityEntitySet {
  user: typeof AdminUserEntity | typeof PortalUserEntity
  credential: typeof AdminCredentialEntity | typeof PortalCredentialEntity
  session: typeof AdminSessionEntity | typeof PortalSessionEntity
  apiKey: typeof AdminApiKeyEntity | typeof PortalApiKeyEntity
}

export function identityEntitiesFor(realm: 'admin' | 'portal'): IdentityEntitySet {
  return realm === 'admin'
    ? {
        user: AdminUserEntity,
        credential: AdminCredentialEntity,
        session: AdminSessionEntity,
        apiKey: AdminApiKeyEntity
      }
    : {
        user: PortalUserEntity,
        credential: PortalCredentialEntity,
        session: PortalSessionEntity,
        apiKey: PortalApiKeyEntity
      }
}

export const ALL_IDENTITY_ENTITIES = [
  AdminUserEntity,
  PortalUserEntity,
  AdminCredentialEntity,
  PortalCredentialEntity,
  AdminSessionEntity,
  PortalSessionEntity,
  AdminApiKeyEntity,
  PortalApiKeyEntity
]
