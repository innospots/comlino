import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { ProjectService } from './service/project.service.js'
import { ProjectRepository } from './repository/project.repository.js'
import { getDb } from '../shared/component-dependencies.js'

declare module 'cordis' {
  interface Context {
    projects: ProjectService
  }
}

export const projectComponent: ComlinoComponentDefinition = {
  id: 'console.projects',
  provides: ['projects'],
  inject: ['database'],
  apply(ctx) {
    const projects = new ProjectService(new ProjectRepository(getDb(ctx)))

    return ctx.provide('projects', projects)
  }
}
