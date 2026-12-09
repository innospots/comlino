/**
 * Workspace domain rules.
 *
 * Persistence goes through {@link WorkspaceRepository}, so every query carries
 * the caller's authorization context and mandatory tenant scope. The service
 * never sees the EntityManager.
 */
import { CommonCodes, ValidationError, type AuthorizationContext } from '@comlino/base'
import { toWorkspaceModel } from '../domain/mapper/workspace.mapper.js'
import type { WorkspaceModel } from '../domain/model/workspace.model.js'
import type { WorkspaceRepository } from '../repository/workspace.repository.js'

const CODE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/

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
}
