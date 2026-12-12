import type { Context } from 'cordis'
import type { DemoProjectService } from '../service/demo-project.service.js'
import { registerListDemoProjectsEndpoint } from './list-projects.endpoint.js'
import { registerReadDemoProjectEndpoint } from './read-project.endpoint.js'

/** Register every demo project endpoint against one service instance. */
export function registerDemoProjectEndpoints(context: Context, projects: DemoProjectService): void {
  registerListDemoProjectsEndpoint(context, projects)
  registerReadDemoProjectEndpoint(context, projects)
}
