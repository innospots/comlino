import type { ContributionRegistrar } from '@comlino/core/runtime'
import { NOTE_RESOURCE } from './note/domain/constants/note.constants.js'
import { NoteCodes } from './note/domain/status/note.status.js'
import { WorkspaceNoteEntity } from './note/domain/entity/workspace-note.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([WorkspaceNoteEntity])
  registrar.statusCodes([...Object.values(NoteCodes)])
  registrar.migrations('./migrations')
  registrar.messages('example.workspace.demo', './resources/i18n')
  registrar.resources([
    {
      code: NOTE_RESOURCE,
      labelKey: 'example.workspace.demo.note.manage',
      scope: 'workspace',
      targets: ['portal']
    }
  ])
}
