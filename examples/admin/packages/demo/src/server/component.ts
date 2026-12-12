import type { Context } from 'cordis'
import projectComponent from './project/component.js'

/**
 * Extension entry for the admin target.
 *
 * The manifest points here. Keep this file as a composition root: every feature
 * owns its service lifecycle and endpoints in `src/server/<feature>/component.ts`.
 */
export default function component(context: Context): void {
  projectComponent(context)
}

component.inject = ['api']
