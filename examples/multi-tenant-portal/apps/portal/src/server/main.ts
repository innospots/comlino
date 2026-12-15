import { bootstrapPortal } from '@comlino/portal'
import { appRoot, createMultiTenantPortalApp } from './app.js'

async function main(): Promise<void> {
  const app = await createMultiTenantPortalApp({ serveClient: true })
  await app.start()

  // Optional config/bootstrap/{roles,users}.yaml. Multi-tenant roles require a
  // tenant; user-only bootstrap is valid, role bootstrap reports the missing tenant.
  await bootstrapPortal(app.ctx, { root: appRoot, tenantMode: 'multi' })

  console.log('Multi-tenant Portal ready')
  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`Multi-tenant Portal failed: ${error.message}`)
  process.exit(1)
})
