import type { ApiRegistry } from '@comlino/service'
import { assertWorkspaceScope, requireNoteAuthorization } from '../../note/endpoint/note-authorization.js'
import {
  MEMBER_ROLE_API_PATH,
  WORKSPACE_ROLE_CODES,
  type WorkspaceRoleCode
} from '../domain/constants/workspace-role.constants.js'
import type { WorkspaceRoleService } from '../service/workspace-role.service.js'

const SET_ROLE_SCHEMA = {
  type: 'object',
  required: ['role'],
  properties: {
    role: { type: 'string', enum: [...WORKSPACE_ROLE_CODES] }
  },
  additionalProperties: false
} as const

export function registerSetMemberRoleEndpoint(api: ApiRegistry, service: WorkspaceRoleService): void {
  api.register({
    id: 'example.workspace.demo.workspace.memberRoles.set',
    method: 'PUT',
    summary: 'Set a workspace member role',
    tags: ['workspace/members'],
    path: `${MEMBER_ROLE_API_PATH}/:workspaceId/member-roles/:userId`,
    access: { type: 'resource', resource: 'workspace.member:manage', scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    schema: { body: SET_ROLE_SCHEMA },
    audit: { action: 'example.workspace.demo.workspace.memberRole.set', resource: 'workspace.member:manage', targetId: 'params.userId' },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      const params = request.params as { workspaceId: string; userId: string }
      assertWorkspaceScope(context, params.workspaceId)
      return service.assign(
        context,
        params.workspaceId,
        params.userId,
        (request.body as { role: WorkspaceRoleCode }).role
      )
    }
  })
}
