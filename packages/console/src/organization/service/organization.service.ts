/**
 * Organization tree domain rules.
 *
 * The tree lives inside a tenant; the repository applies that boundary on every
 * query, so the service never filters by tenant id itself.
 */
import {
  CommonCodes,
  ConflictError,
  NotFoundError,
  ValidationError,
  buildTree,
  type AuthorizationContext,
  type TreeNode
} from '@comlino/base'
import { toOrganizationModel } from '../domain/mapper/organization.mapper.js'
import type { OrganizationModel } from '../domain/model/organization.model.js'
import type { OrganizationRepository } from '../repository/organization.repository.js'

const CODE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/

/** Membership existence check, injected so the port stays explicit. */
export interface OrganizationMemberPort {
  /** Whether the user is an active member of the given tenant. */
  isActiveTenantMember(userId: string, tenantId: string): Promise<boolean>
}

/** Organization tree and membership operations. */
export class OrganizationService {
  constructor(
    private readonly repository: OrganizationRepository,
    private readonly tenantMembers: OrganizationMemberPort
  ) {}

  /** Create a node; the parent must already exist in the same tenant. */
  async create(
    context: AuthorizationContext,
    input: { code: string; name: string; parentId?: string }
  ): Promise<OrganizationModel> {
    if (!CODE_PATTERN.test(input.code)) {
      throw new ValidationError(
        [{ field: 'code', code: 'INVALID', message: 'invalid code' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    const name = input.name?.trim()
    if (!name) {
      throw new ValidationError(
        [{ field: 'name', code: 'REQUIRED', message: 'name is required' }],
        CommonCodes.INVALID_ARGUMENT
      )
    }
    if (input.parentId !== undefined) {
      const parent = await this.repository.findParentForCreate(context, input.parentId)
      if (!parent) throw new NotFoundError()
    }
    const duplicate = await this.repository.findDuplicateForCreate(context, input.parentId, input.code)
    if (duplicate) throw new ConflictError(undefined, { field: 'code' })
    const entity = await this.repository.createOne(context, {
      code: input.code,
      name,
      ...(input.parentId !== undefined ? { parentId: input.parentId } : {})
    })
    return toOrganizationModel(entity)
  }

  /** List the caller's tenant nodes. */
  async list(context: AuthorizationContext): Promise<OrganizationModel[]> {
    const rows = await this.repository.list(context)
    return rows.map(toOrganizationModel)
  }

  /** Build the tenant organization tree. */
  async tree(context: AuthorizationContext): Promise<TreeNode<OrganizationModel>[]> {
    return buildTree(await this.list(context))
  }

  /** Add or reactivate a member; the user must already belong to the tenant. */
  async addMember(
    context: AuthorizationContext,
    input: { organizationId: string; userId: string }
  ): Promise<void> {
    const node = await this.repository.findNodeForMember(context, input.organizationId)
    if (!node) throw new NotFoundError()
    const tenantId = 'tenantId' in context.scope ? context.scope.tenantId : undefined
    if (!tenantId) throw new NotFoundError()
    if (!(await this.tenantMembers.isActiveTenantMember(input.userId, tenantId))) {
      throw new NotFoundError()
    }
    await this.repository.saveMember(context, { ...input, status: 'ACTIVE' })
  }

  /** Mark a member removed. */
  async removeMember(
    context: AuthorizationContext,
    input: { organizationId: string; userId: string }
  ): Promise<void> {
    const existing = await this.repository.findMember(context, input.organizationId, input.userId)
    if (!existing) throw new NotFoundError()
    await this.repository.saveMember(context, { ...input, status: 'REMOVED' })
  }

  /** Members of one node. */
  async members(
    context: AuthorizationContext,
    organizationId: string
  ): Promise<Array<{ userId: string; status: string }>> {
    const rows = await this.repository.listMembers(context, organizationId)
    return rows.map((row) => ({ userId: row.userId, status: row.status }))
  }
}
