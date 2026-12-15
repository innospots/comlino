import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { registerNoteEndpoints } from './note/index.js'
import { WorkspaceNoteRepository } from './note/repository/workspace-note.repository.js'
import { WorkspaceNoteService } from './note/service/workspace-note.service.js'
import { registerGetWorkspaceReportEndpoint } from './report/endpoint/get-workspace-report.endpoint.js'
import { WorkspaceReportRepository } from './report/repository/workspace-report.repository.js'
import { WorkspaceReportService } from './report/service/workspace-report.service.js'
import { registerWorkspaceRoleEndpoints } from './workspace-role/endpoint/register-workspace-role-endpoints.js'
import { WorkspaceRoleService } from './workspace-role/service/workspace-role.service.js'

export default function component(context: Context): void {
  const db = context.get('database') as DatabaseService
  const iam = context.get('iam') as IamService
  const notes = new WorkspaceNoteService(new WorkspaceNoteRepository(db))
  registerNoteEndpoints(context.get('api') as ApiRegistry, notes)
  registerGetWorkspaceReportEndpoint(
    context.get('api') as ApiRegistry,
    new WorkspaceReportService(new WorkspaceReportRepository(db))
  )
  registerWorkspaceRoleEndpoints(
    context.get('api') as ApiRegistry,
    new WorkspaceRoleService(db, iam)
  )
}

component.inject = ['api', 'database', 'iam']
