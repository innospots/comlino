import type { AuthorizationContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import { TenantRepository } from '@comlino/core/database'
import {
  ORGANIZATION_CREATE,
  ORGANIZATION_LIST,
  ORGANIZATION_MEMBER_ADD
} from '../domain/constants/organization.constants.js'
import { OrganizationEntity, type OrganizationMemberEntity } from '../domain/entity/index.js'
import { OrganizationMemberStore } from './organization-member.repository.js'

/**
 * Organization tree persistence, always inside the caller's tenant.
 *
 * Separate repositories per operation so each authorizes its own resource: a
 * read-only grant cannot create a node or add a member.
 */
export class OrganizationRepository {
  private readonly read: TenantRepository<OrganizationEntity>
  private readonly create: TenantRepository<OrganizationEntity>
  private readonly nodeForMember: TenantRepository<OrganizationEntity>
  private readonly memberStore: OrganizationMemberStore
  private readonly nodeForCreate: TenantRepository<OrganizationEntity>

  constructor(db: DatabaseService) {
    this.read = new TenantRepository<OrganizationEntity>(db, {
      entity: OrganizationEntity,
      resource: ORGANIZATION_LIST,
      idField: 'organizationId',
      allowedSorts: ['code', 'name', 'createdAt']
    })
    this.create = new TenantRepository<OrganizationEntity>(db, {
      entity: OrganizationEntity,
      resource: ORGANIZATION_CREATE,
      idField: 'organizationId',
      creatableFields: ['parentId', 'code', 'name', 'status']
    })
    this.memberStore = new OrganizationMemberStore(db)
    // A context carries one resource, so the node existence check performed while
    // adding a member must authorize under the member resource.
    this.nodeForMember = new TenantRepository<OrganizationEntity>(db, {
      entity: OrganizationEntity,
      resource: ORGANIZATION_MEMBER_ADD,
      idField: 'organizationId'
    })
    // Same reason for create: the parent and duplicate lookups that precede a
    // create must authorize under the create resource.
    this.nodeForCreate = new TenantRepository<OrganizationEntity>(db, {
      entity: OrganizationEntity,
      resource: ORGANIZATION_CREATE,
      idField: 'organizationId'
    })
  }

  /** Parent lookup authorized under the create resource. */
  async findParentForCreate(
    context: AuthorizationContext,
    parentId: string
  ): Promise<OrganizationEntity | null> {
    return (await this.nodeForCreate.findOne(
      context,
      { organizationId: parentId } as never
    )) as OrganizationEntity | null
  }

  /** Duplicate-code lookup authorized under the create resource. */
  async findDuplicateForCreate(
    context: AuthorizationContext,
    parentId: string | undefined,
    code: string
  ): Promise<OrganizationEntity | null> {
    return (await this.nodeForCreate.findOne(
      context,
      { parentId: parentId ?? null, code } as never
    )) as OrganizationEntity | null
  }

  /** Node existence check authorized under the member resource. */
  async findNodeForMember(
    context: AuthorizationContext,
    organizationId: string
  ): Promise<OrganizationEntity | null> {
    return (await this.nodeForMember.findOne(
      context,
      { organizationId } as never
    )) as OrganizationEntity | null
  }

  /** All nodes of the caller's tenant, ordered by code. */
  async list(context: AuthorizationContext): Promise<OrganizationEntity[]> {
    return (await this.read.find(context, {}, { orderBy: { code: 'asc' } })) as OrganizationEntity[]
  }

  /** One node by id inside the caller's tenant. */
  async findById(
    context: AuthorizationContext,
    organizationId: string
  ): Promise<OrganizationEntity | null> {
    return (await this.read.findOne(context, { organizationId } as never)) as OrganizationEntity | null
  }

  /** Node by parent + code, used for the uniqueness pre-check. */
  async findByParentCode(
    context: AuthorizationContext,
    parentId: string | undefined,
    code: string
  ): Promise<OrganizationEntity | null> {
    return (await this.read.findOne(
      context,
      { parentId: parentId ?? null, code } as never
    )) as OrganizationEntity | null
  }

  /** Create a node. */
  async createOne(
    context: AuthorizationContext,
    input: { code: string; name: string; parentId?: string }
  ): Promise<OrganizationEntity> {
    return (await this.create.create(context, {
      code: input.code,
      name: input.name,
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
      status: 'ACTIVE'
    })) as OrganizationEntity
  }

  /** Member rows of one node. */
  async listMembers(
    context: AuthorizationContext,
    organizationId: string
  ): Promise<OrganizationMemberEntity[]> {
    return this.memberStore.list(context, organizationId)
  }

  /** Member row for one user in one node. */
  async findMember(
    context: AuthorizationContext,
    organizationId: string,
    userId: string
  ): Promise<OrganizationMemberEntity | null> {
    return this.memberStore.find(context, organizationId, userId)
  }

  /** Create or reactivate a member row. */
  async saveMember(
    context: AuthorizationContext,
    input: { organizationId: string; userId: string; status: 'ACTIVE' | 'REMOVED' }
  ): Promise<void> {
    await this.memberStore.save(context, input)
  }
}
