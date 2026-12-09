import type { ApiRegistry } from '@comlino/service'
import type { ProjectService } from '../service/project.service.js'
import { registerListProjectEndpoint } from './list-project.endpoint.js'
import { registerCreateProjectEndpoint } from './create-project.endpoint.js'

/** Registers every `project` route. Components call only this aggregator. */
export function registerProjectEndpoints(api: ApiRegistry, projects: ProjectService): void {
  registerListProjectEndpoint(api, projects)
  registerCreateProjectEndpoint(api, projects)
}
