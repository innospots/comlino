/**
 * Project domain rules.
 *
 * The parent workspace is validated inside the repository so the check carries
 * the same tenant/workspace boundary as the write itself.
 */
import { CODE_PATTERN } from '../domain/constant/project.constants.js'
import { CommonCodes, NotFoundError, ValidationError, type AuthorizationContext } from '@comlino/base'
import { toProjectModel } from '../domain/mapper/project.mapper.js'
import type { ProjectModel } from '../domain/model/project.model.js'
import type { ProjectRepository } from '../repository/project.repository.js'


/** Tenant- and workspace-scoped project operations. */
export class ProjectService {
  constructor(private readonly repository: ProjectRepository) {}

  /** Create a project under an active workspace of the caller's tenant. */
  async create(
    context: AuthorizationContext,
    input: { code: string; name: string }
  ): Promise<ProjectModel> {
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
    const workspaceId = 'workspaceId' in context.scope ? context.scope.workspaceId : undefined
    if (!workspaceId) throw new NotFoundError()
    if (!(await this.repository.hasActiveWorkspace(context, workspaceId))) {
      throw new NotFoundError()
    }
    const entity = await this.repository.createOne(context, { code: input.code, name })
    return toProjectModel(entity)
  }

  /** List projects in the caller's workspace. */
  async list(context: AuthorizationContext): Promise<ProjectModel[]> {
    const rows = await this.repository.list(context)
    return rows.map(toProjectModel)
  }
}
