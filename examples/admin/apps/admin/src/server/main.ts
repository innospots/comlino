import { bootstrapAdmin, seedAdminSuperRole } from '@comlino/admin'
import { createAdminExampleApp, appRoot } from './app.js'

/** Admin example entry: start, optional bootstrap, then expose /docs. */
async function main(): Promise<void> {
  const app = await createAdminExampleApp()
  await app.start()

  // Controlled first-admin path kept for the standalone example.
  const username = process.env.BOOTSTRAP_ADMIN_USERNAME
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD
  if (username && password) {
    const identity = app.ctx.get('identity') as
      | { register(input: { username: string; password: string; displayName?: string }): Promise<{ id: string }> }
      | undefined
    if (!identity) throw new Error('Admin bootstrap requires the identity service')
    try {
      const user = await identity.register({ username, password, displayName: 'Bootstrap Admin' })
      await seedAdminSuperRole(app.ctx, { userId: user.id })
      console.log(`bootstrap admin ${username} created`)
    } catch (error) {
      console.log(`bootstrap admin skipped: ${(error as Error).message}`)
    }
  }

  // Optional file bootstrap: config/bootstrap/{roles,users}.yaml. It is a no-op
  // when the files do not exist.
  await bootstrapAdmin(app.ctx, { root: appRoot })

  console.log('Admin example ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`Admin example failed: ${error.message}`)
  process.exit(1)
})
