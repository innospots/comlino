import type { ApiRegistry } from '@comlino/service'
import { assertWorkspaceScope, requireNoteAuthorization } from '../../note/endpoint/note-authorization.js'
import { MEMBER_ROLE_API_PATH } from '../domain/constants/workspace-role.constants.js'
import type { WorkspaceRoleService } from '../service/workspace-role.service.js'

export function registerListMemberRolesEndpoint(api: ApiRegistry, service: WorkspaceRoleService): void {
  api.register({
    id: 'example.workspace.demo.workspace.memberRoles.list',
    method: 'GET',
    summary: 'List workspace member role assignments',
    tags: ['workspace/members'],
    path: `${MEMBER_ROLE_API_PATH}/:workspaceId/member-roles`,
    access: { type: 'resource', resource: 'workspace.member:list', scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      assertWorkspaceScope(context, (request.params as { workspaceId: string }).workspaceId)
      return service.list(context)
    }
  })
}
