import type { Context } from 'cordis'
import { registerDemoProjectEndpoints } from './endpoint/register-project-endpoints.js'
import { DemoProjectService } from './service/demo-project.service.js'

/**
 * Demo project feature component.
 *
 * Owns the feature's mock service and endpoint registration. The extension entry
 * (`src/server/component.ts`) composes feature components; add one component per
 * domain instead of growing a single global component.
 */
export default function component(context: Context): void {
  const projects = new DemoProjectService()
  registerDemoProjectEndpoints(context, projects)
}

component.inject = ['api']
