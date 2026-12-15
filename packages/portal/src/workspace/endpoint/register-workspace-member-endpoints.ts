import type { ApiRegistry } from '@comlino/service'
import { authorizationOf } from '../../request-context.js'
import { WORKSPACE_MEMBER_LIST, WORKSPACE_MEMBER_MANAGE } from '@comlino/console'
import type { WorkspaceService } from '@comlino/console'

export function registerWorkspaceMemberEndpoints(api: ApiRegistry, workspaces: WorkspaceService): void {
  const path = '/api/workspaces/:workspaceId/members'
  api.register({
    id: 'workspace.members.list',
    method: 'GET',
    path,
    access: { type: 'resource', resource: WORKSPACE_MEMBER_LIST, scope: 'workspace' },
    dataScope: { require: 'workspace' },
    handler: (request) => workspaces.listMembers(authorizationOf(request), (request.params as { workspaceId: string }).workspaceId)
  })
  api.register({
    id: 'workspace.members.add',
    method: 'PUT',
    path: path + '/:userId',
    access: { type: 'resource', resource: WORKSPACE_MEMBER_MANAGE, scope: 'workspace' },
    dataScope: { require: 'workspace' },
    handler: async (request) => {
      const { workspaceId, userId } = request.params as { workspaceId: string; userId: string }
      await workspaces.addMember(authorizationOf(request), workspaceId, userId)
      return { added: true }
    }
  })
  api.register({
    id: 'workspace.members.remove',
    method: 'DELETE',
    path: path + '/:userId',
    access: { type: 'resource', resource: WORKSPACE_MEMBER_MANAGE, scope: 'workspace' },
    dataScope: { require: 'workspace' },
    handler: async (request) => {
      const { workspaceId, userId } = request.params as { workspaceId: string; userId: string }
      await workspaces.removeMember(authorizationOf(request), workspaceId, userId)
      return { removed: true }
    }
  })
}
