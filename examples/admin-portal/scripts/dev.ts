import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const envFile = `${root}.env`
const env: NodeJS.ProcessEnv = { ...process.env }
if (existsSync(envFile)) {
  for (const line of (await readFile(envFile, 'utf8')).split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const index = trimmed.indexOf('=')
    if (index < 0) continue
    env[trimmed.slice(0, index)] ??= trimmed.slice(index + 1)
  }
} else {
  console.error('Missing .env; copy .env.example and configure keys/passwords')
  process.exit(2)
}
const children = ['admin', 'portal'].map((target) =>
  spawn('npx', ['tsx', `${root}apps/${target}/src/server/main.ts`], {
    cwd: root,
    stdio: 'inherit',
    env: { ...env, COMLINO_PROFILE: 'dev', COMLINO_NODE_ID: target === 'admin' ? '1' : '2' }
  })
)
const stop = () => {
  for (const child of children) child.kill('SIGTERM')
  setTimeout(() => process.exit(0), 1000)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
for (const child of children) child.on('exit', (code) => {
  if (code && code !== 0) {
    stop()
    process.exitCode = code
  }
})
