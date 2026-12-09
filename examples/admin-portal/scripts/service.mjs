#!/usr/bin/env node
/**
 * Release service controller: start / stop / status / restart one realm.
 *
 * The release package contains release.json, the built app, its extension
 * artifacts and a vendored node_modules tree. Run this from the unpacked package
 * root.
 */
import { mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const release = JSON.parse(readFileSync(join(root, 'release.json'), 'utf8'))
const appDir = join(root, release.appDir)
const runDir = join(root, '.run')
const logsDir = join(root, 'logs')
const pidFile = join(runDir, `${release.realm}.pid`)
const logFile = join(logsDir, `${release.realm}.log`)
const healthUrl = `http://127.0.0.1:${release.port}${release.healthPath ?? '/health/ready'}`

const command = process.argv[2] ?? 'status'

function readPid() {
  try {
    return Number(readFileSync(pidFile, 'utf8').trim())
  } catch {
    return undefined
  }
}

function alive(pid) {
  if (!pid) return false
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

function removePid() {
  rmSync(pidFile, { force: true })
}

async function health() {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2000)
    const response = await fetch(healthUrl, { signal: controller.signal })
    clearTimeout(timer)
    const body = await response.json().catch(() => undefined)
    return { ok: response.ok, status: response.status, body }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function start() {
  const pid = readPid()
  if (alive(pid)) {
    console.log(`${release.realm} already running (pid ${pid})`)
    return 0
  }
  removePid()
  mkdirSync(runDir, { recursive: true })
  mkdirSync(logsDir, { recursive: true })
  const log = openSync(logFile, 'a')
  const child = spawn(process.execPath, ['--env-file-if-exists=.env', join(appDir, 'dist/server/main.js')], {
    cwd: root,
    detached: true,
    stdio: ['ignore', log, log],
    env: {
      ...process.env,
      COMLINO_PROFILE: process.env.COMLINO_PROFILE ?? release.profile ?? 'prod'
    }
  })
  child.unref()
  writeFileSync(pidFile, `${child.pid}\n`)
  console.log(`${release.realm} started (pid ${child.pid}); log: ${logFile}`)
  return 0
}

async function stop() {
  const pid = readPid()
  if (!alive(pid)) {
    removePid()
    console.log(`${release.realm} is not running`)
    return 0
  }
  process.kill(pid, 'SIGTERM')
  for (let i = 0; i < 20; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 500))
    if (!alive(pid)) {
      removePid()
      console.log(`${release.realm} stopped`)
      return 0
    }
  }
  process.kill(pid, 'SIGKILL')
  removePid()
  console.log(`${release.realm} force-stopped`)
  return 0
}

async function status() {
  const pid = readPid()
  const running = alive(pid)
  const healthResult = running ? await health() : { ok: false, error: 'process not running' }
  const result = {
    realm: release.realm,
    pid: running ? pid : null,
    running,
    healthy: healthResult.ok,
    health: healthResult,
    port: release.port,
    logFile
  }
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`${release.realm}: ${running ? `running (pid ${pid})` : 'stopped'}`)
    console.log(`health: ${healthResult.ok ? 'ready' : 'not ready'} (${healthUrl})`)
    if (!healthResult.ok && healthResult.error) console.log(`reason: ${healthResult.error}`)
    console.log(`log: ${logFile}`)
  }
  return running && healthResult.ok ? 0 : 1
}

async function main() {
  switch (command) {
    case 'start':
      return start()
    case 'stop':
      return stop()
    case 'restart':
      await stop()
      return start()
    case 'status':
      return status()
    default:
      console.error('usage: service.mjs <start|stop|restart|status> [--json]')
      return 2
  }
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
