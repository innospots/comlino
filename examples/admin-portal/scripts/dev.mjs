#!/usr/bin/env node
/**
 * Start both realm shells in an order that is safe for a fresh shared database.
 *
 * Both apps are allowed to `createSchema` in development. `schema.update()` is
 * additive, but two processes racing on an empty SQLite file can still both try
 * to create the same business table. Start the portal first, wait until it is
 * ready, then start admin; admin then only adds its own identity tables.
 */
import { spawn } from 'node:child_process'

const root = process.cwd()
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'

function child(filter) {
  return spawn(pnpm, ['--filter', filter, 'dev'], {
    cwd: root,
    stdio: 'inherit',
    env: process.env
  })
}

async function waitFor(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`timed out waiting for ${url}`)
}

const portal = child('@example/portal-app')
let admin

const shutdown = (signal = 'SIGTERM') => {
  admin?.kill(signal)
  portal.kill(signal)
  process.exit(0)
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))

portal.on('exit', (code) => {
  if (admin === undefined) {
    console.error(`portal exited before becoming ready (code ${code ?? 'null'})`)
    process.exit(code ?? 1)
  }
  admin.kill('SIGTERM')
  process.exit(code ?? 1)
})

try {
  await waitFor('http://127.0.0.1:8092/health/ready', 30_000)
  console.log('portal ready; starting admin')
  admin = child('@example/admin-app')
  admin.on('exit', (code) => {
    portal.kill('SIGTERM')
    process.exit(code ?? 1)
  })
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  shutdown()
}
