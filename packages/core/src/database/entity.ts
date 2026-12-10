/**
 * Mapped-superclass entity bases shared by framework and business domains.
 *
 * Base classes are abstract/inlined, not tables. Scope bases add tenant/workspace/
 * project fields and indexes; soft-delete and optimistic-lock bases are opt-in.
 */
import 'reflect-metadata'
import { FIELD_LENGTH } from './length.js'
import { Entity, Index, Property } from '@mikro-orm/decorators/legacy'

/**
 * Shared entity bases. They are mapped superclasses (`abstract: true`), not
 * tables, and never use single-table discriminator inheritance. Concrete
 * entities extend exactly the scope they need.
 */

/**
 * Common UTC timestamps. BaseEntity intentionally has no primary-key field:
 * every concrete entity declares its own business-named primary key.
 */
@Entity({ abstract: true })
export abstract class BaseEntity {
  /** Concrete entities must override this static method. */
  static idPrefix(): string {
    throw new Error('Concrete entities must override static idPrefix(): string')
  }

  @Property({ type: 'datetime' })
  createdAt: Date = new Date()

  @Property({ type: 'datetime', onUpdate: () => new Date() })
  updatedAt: Date = new Date()
}

/** Adds actor attribution; service/system identities are explicit strings. */
@Entity({ abstract: true })
export abstract class AuditableEntity extends BaseEntity {
  @Property({ type: 'string', length: FIELD_LENGTH.medium })
  createdBy = 'system'

  @Property({ type: 'string', length: FIELD_LENGTH.medium })
  updatedBy = 'system'
}

/** Auditable entity associated with an application. */
@Entity({ abstract: true })
export abstract class ApplicationScopedEntity extends AuditableEntity {
  @Property({ type: 'string', length: 128 })
  @Index()
  applicationId!: string
}

/** @deprecated Use ApplicationScopedEntity. */
export { ApplicationScopedEntity as AdminEntity }

/** Owner-based resources for SELF data scope. */
@Entity({ abstract: true })
export abstract class OwnedEntity extends AuditableEntity {
  @Property({ type: 'string', length: 32 })
  ownerType!: string

  @Property({ type: 'string', length: 32 })
  @Index()
  ownerId!: string
}

/** Tenant is the mandatory data boundary. */
@Entity({ abstract: true })
export abstract class TenantEntity extends AuditableEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  tenantId!: string
}

/** Workspace-scoped data; tenant remains mandatory. */
@Entity({ abstract: true })
export abstract class WorkspaceEntity extends TenantEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  workspaceId!: string
}

/** Project-scoped data; workspace and tenant remain mandatory. */
@Entity({ abstract: true })
export abstract class ProjectEntity extends WorkspaceEntity {
  @Property({ type: 'string', length: 32 })
  @Index()
  projectId!: string
}

/** Opt-in soft delete. */
@Entity({ abstract: true })
export abstract class SoftDeletableEntity extends BaseEntity {
  @Property({ type: 'datetime', nullable: true })
  deletedAt?: Date

  get isDeleted(): boolean {
    return this.deletedAt !== undefined
  }
}

/** Opt-in optimistic locking; repositories verify affected rows. */
@Entity({ abstract: true })
export abstract class VersionedEntity extends BaseEntity {
  @Property({ version: true, type: 'integer' })
  version = 0
}

/** All mapped superclasses, useful for metadata tests and diagnostics. */
export const ENTITY_BASES = [
  BaseEntity,
  AuditableEntity,
  ApplicationScopedEntity,
  OwnedEntity,
  TenantEntity,
  WorkspaceEntity,
  ProjectEntity,
  SoftDeletableEntity,
  VersionedEntity
] as const
