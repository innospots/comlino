import { bootstrapPortal } from '@comlino/portal'
import { appRoot, createProjectPortalApp, exampleTenant } from './app.js'

async function main(): Promise<void> {
  const app = await createProjectPortalApp({ serveClient: true })
  await app.start()

  // Optional config/bootstrap/{roles,users}.yaml; users are provisioned into the
  // fixed tenant and declared roles are created/bound inside that tenant.
  await bootstrapPortal(app.ctx, {
    root: appRoot,
    tenantMode: 'single',
    tenant: exampleTenant
  })

  console.log('Project Portal ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`project-portal failed: ${error.message}`)
  process.exit(1)
})
