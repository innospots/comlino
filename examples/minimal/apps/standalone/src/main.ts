import { createMinimalApp } from './app.js'

async function main(): Promise<void> {
  const app = await createMinimalApp()
  await app.start()
  console.log('minimal application ready')

  const shutdown = async (): Promise<void> => {
    await app.stop()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown())
  process.on('SIGTERM', () => void shutdown())
}

main().catch((error: Error) => {
  console.error(`Minimal application failed: ${error.message}`)
  process.exit(1)
})
