/**
 * Workspace domain rules.
 *
 * Persistence goes through {@link WorkspaceRepository}, so every query carries
 * the caller's authorization context and mandatory tenant scope. The service
 * never sees the EntityManager.
 */
import { CODE_PATTERN } from '../domain/constant/workspace.constants.js'
import { CommonCodes, ValidationError, type AuthorizationContext } from '@comlino/base'
import { toWorkspaceModel } from '../domain/mapper/workspace.mapper.js'
import type { WorkspaceModel } from '../domain/model/workspace.model.js'
import type { WorkspaceRepository } from '../repository/workspace.repository.js'


/** Tenant-scoped workspace operations. */
export class WorkspaceService {
  constructor(private readonly repository: WorkspaceRepository) {}

  /** Create a workspace in the caller's tenant. */
  async create(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<WorkspaceModel> {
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
    const entity = await this.repository.createOne(context, { code: input.code, name })
    return toWorkspaceModel(entity)
  }

  /** List the caller's tenant workspaces. */
  async list(context: AuthorizationContext): Promise<WorkspaceModel[]> {
    const rows = await this.repository.list(context)
    return rows.map(toWorkspaceModel)
  }
  async listMembers(context: AuthorizationContext, workspaceId: string) {
    return this.repository.members.list(context, workspaceId)
  }

  async addMember(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    await this.repository.members.add(context, workspaceId, userId)
  }

  async removeMember(context: AuthorizationContext, workspaceId: string, userId: string): Promise<void> {
    await this.repository.members.remove(context, workspaceId, userId)
  }
}
