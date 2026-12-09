import { bootstrapPortal } from '@comlino/portal'
import { appRoot, createWorkspacePortalApp, exampleTenant } from './app.js'

async function main(): Promise<void> {
  const app = await createWorkspacePortalApp({ serveClient: true })
  await app.start()

  await bootstrapPortal(app.ctx, {
    root: appRoot,
    tenantMode: 'single',
    tenant: exampleTenant
  })

  console.log('Workspace Portal ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`workspace portal failed: ${error.message}`)
  process.exit(1)
})
