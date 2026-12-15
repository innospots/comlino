import type { ApiRegistry } from '@comlino/service'
import { REPORT_RESOURCE, WORKSPACE_NOTE_API_PATH } from '../../note/domain/constants/note.constants.js'
import { assertWorkspaceScope, requireNoteAuthorization } from '../../note/endpoint/note-authorization.js'
import type { WorkspaceReportService } from '../service/workspace-report.service.js'

export function registerGetWorkspaceReportEndpoint(
  api: ApiRegistry,
  service: WorkspaceReportService
): void {
  api.register({
    id: 'example.workspace.demo.workspaces.report.read',
    method: 'GET',
    summary: 'Read the workspace report',
    tags: ['workspace/report'],
    path: `${WORKSPACE_NOTE_API_PATH}/:workspaceId/report`,
    access: { type: 'resource', resource: REPORT_RESOURCE, scope: 'workspace' },
    dataScope: { require: 'workspace', workspaceMembership: true },
    handler: async (request) => {
      const context = requireNoteAuthorization(request)
      const workspaceId = assertWorkspaceScope(context, (request.params as { workspaceId: string }).workspaceId)
      return service.get(context, workspaceId)
    }
  })
}
