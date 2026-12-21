import { fileURLToPath } from 'node:url'
import type { ComlinoApplication } from '@comlino/core/runtime'
import { bootstrapAdmin as bootstrapAdminRealm, seedAdminSuperRole } from '@comlino/admin'

const appRoot = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Admin startup bootstrap.
 *
 * 1. Environment bootstrap: create the first super-admin once (optional).
 * 2. File bootstrap: config/bootstrap/{roles,users}.yaml (optional).
 *
 * The two paths are idempotent; an existing username is not re-created and keeps
 * its current password.
 */
export async function bootstrapAdmin(app: ComlinoApplication): Promise<void> {
  await bootstrapFromEnvironment(app)
  await bootstrapAdminRealm(app.ctx, { root: appRoot })
}

async function bootstrapFromEnvironment(app: ComlinoApplication): Promise<void> {
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD
  if (!username || !password) return

  const identity = app.ctx.get('identity') as
    | {
        register(
          input: { username: string; password: string; displayName?: string },
          options?: { passwordChangeRequired?: boolean }
        ): Promise<{ id: string }>
      }
    | undefined
  if (!identity) throw new Error('Admin bootstrap requires the identity service')

  try {
    const user = await identity.register(
      {
        username,
        password,
        displayName: 'Bootstrap Admin'
      },
      { passwordChangeRequired: true }
    )
    await seedAdminSuperRole(app.ctx, { userId: user.id })
    console.log(`bootstrap admin ${username} created`)
  } catch (error) {
    console.log(`bootstrap admin skipped: ${(error as Error).message}`)
  }
}
