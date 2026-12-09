import type { ContributionRegistrar } from '@comlino/core/runtime'
import { TASK_RESOURCE } from './task/domain/constants/task.constants.js'
import { TaskCodes } from './task/domain/status/task.status.js'
import { ProjectTaskEntity } from './task/domain/entity/project-task.entity.js'

export function contribute(registrar: ContributionRegistrar): void {
  registrar.entities([ProjectTaskEntity])
  registrar.statusCodes([...Object.values(TaskCodes)])
  registrar.migrations('./migrations')
  registrar.messages('example.project.demo', './resources/i18n')
  registrar.resources([
    {
      code: TASK_RESOURCE,
      labelKey: 'example.project.demo.task.manage',
      scope: 'project',
      targets: ['portal']
    }
  ])
}
