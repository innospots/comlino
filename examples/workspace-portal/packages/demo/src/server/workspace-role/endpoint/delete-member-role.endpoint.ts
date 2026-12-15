import type { ApiRegistry } from '@comlino/service'
import { assertWorkspaceScope, requireNoteAuthorization } from '../../note/endpoint/note-authorization.js'
import { MEMBER_ROLE_API_PATH } from '../domain/constants/workspace-role.constants.js'
import type { WorkspaceRoleService } from '../service/workspace-role.service.js'

export function registerDeleteMemberRoleEndpoint(api: ApiRegistry, service: WorkspaceRoleService): void {
  api.register({
    id: 'example.workspace.demo.workspace.memberRoles.delete',
    method: 'DELETE',
    summary: 'Remove a workspace member role',
    tags: ['workspace/members'],
    path: `${MEMBER_ROLE_API_PATH}/:workspaceId/member-roles/:userId`,
    access: { type: 'resource', resource: 'workspace.member:manage', scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    audit: { action: 'example.workspace.demo.workspace.memberRole.delete', resource: 'workspace.member:manage', targetId: 'params.userId' },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      const params = request.params as { workspaceId: string; userId: string }
      assertWorkspaceScope(context, params.workspaceId)
      await service.remove(context, params.userId)
      return { removed: true }
    }
  })
}
