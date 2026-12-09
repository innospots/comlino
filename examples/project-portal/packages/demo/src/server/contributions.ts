import type { ContributionRegistrar } from '@comlino/core/runtime'
import { ProjectTaskEntity } from './domains/task/task.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([ProjectTaskEntity])
  registrar.migrations('./migrations')
  registrar.resources([
    {
      code: 'example.project.demo.task:manage',
      labelKey: 'example.project.demo.task.manage',
      scope: 'project',
      targets: ['portal']
    }
  ])
}
