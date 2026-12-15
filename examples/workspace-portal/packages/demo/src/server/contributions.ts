import type { ContributionRegistrar } from '@comlino/core/runtime'
import { NOTE_MANAGE, NOTE_READ, REPORT_RESOURCE } from './note/domain/constants/note.constants.js'
import { NoteCodes } from './note/domain/status/note.status.js'
import { WorkspaceNoteEntity } from './note/domain/entity/workspace-note.entity.js'
import { WorkspaceMemberRoleEntity } from './workspace-role/domain/entity/workspace-member-role.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([WorkspaceNoteEntity, WorkspaceMemberRoleEntity])
  registrar.statusCodes([...Object.values(NoteCodes)])
  registrar.migrations('./migrations')
  registrar.messages('example.workspace.demo', './resources/i18n')
  registrar.resources([
    {
      code: NOTE_READ,
      labelKey: 'example.workspace.demo.note.read',
      scope: 'workspace',
      targets: ['portal']
    },
    {
      code: NOTE_MANAGE,
      labelKey: 'example.workspace.demo.note.manage',
      scope: 'workspace',
      targets: ['portal']
    },
    {
      code: REPORT_RESOURCE,
      labelKey: 'example.workspace.demo.report.read',
      scope: 'workspace',
      targets: ['portal']
    }
  ])
}
