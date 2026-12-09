import { fileURLToPath } from 'node:url'
import type { ComlinoApplication } from '@comlino/core/runtime'
import { bootstrapPortal } from '@comlino/portal'

const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Portal startup bootstrap from config/bootstrap/{roles,users}.yaml.
 *
 * Users go through the normal registration pipeline (personal tenant/profile),
 * then declared roles are created in each user's tenant and bound.
 */
export async function bootstrapPortalRealm(app: ComlinoApplication): Promise<void> {
  await bootstrapPortal(app.ctx, { root: appRoot, tenantMode: 'personal' })
}
