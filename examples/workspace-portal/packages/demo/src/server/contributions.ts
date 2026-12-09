import type { ContributionRegistrar } from '@comlino/core/runtime'
import { WorkspaceNoteEntity } from './domains/note/note.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([WorkspaceNoteEntity])
  registrar.migrations('./migrations')
  registrar.resources([
    {
      code: 'example.workspace.demo.note:manage',
      labelKey: 'example.workspace.demo.note.manage',
      scope: 'workspace',
      targets: ['portal']
    }
  ])
}
