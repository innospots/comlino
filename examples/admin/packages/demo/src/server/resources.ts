import type { ResourceDefinition } from '@comlino/core/runtime'
import { DEMO_PROJECT_LIST, DEMO_PROJECT_READ } from './project/project.constants.js'

/** Admin-only demo resources, all at system scope. */
export const DEMO_RESOURCES: ReadonlyArray<ResourceDefinition> = [
  {
    code: DEMO_PROJECT_LIST,
    labelKey: 'example.admin.demo.project.list',
    scope: 'system',
    targets: ['admin']
  },
  {
    code: DEMO_PROJECT_READ,
    labelKey: 'example.admin.demo.project.read',
    scope: 'system',
    targets: ['admin']
  }
]
