import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import { WorkspaceService } from './service/workspace.service.js'
import { WorkspaceRepository } from './repository/workspace.repository.js'
import { getDb } from '../shared/component-dependencies.js'

declare module 'cordis' {
  interface Context {
    workspaces: WorkspaceService
  }
}

export const workspaceComponent: ComlinoComponentDefinition = {
  id: 'console.workspaces',
  provides: ['workspaces'],
  inject: ['database'],
  apply(ctx) {
    const workspaces = new WorkspaceService(new WorkspaceRepository(getDb(ctx)))

    return ctx.provide('workspaces', workspaces)
  }
}
