/**
 * Remote acquisition adapters.
 *
 * Git sources require an allowed host and resolve to an immutable commit; npm
 * sources use npm pack with lifecycle scripts disabled. Both use argument arrays,
 * never a shell, and return a temporary directory/archive for validation.
 */
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

/** Remote Git allowlist, timeout and environment overrides. */
export interface GitSourceOptions {
  /** Allowed HTTPS/SSH hosts; empty means no remote Git sources. */
  allowedHosts?: ReadonlyArray<string>
  timeoutMs?: number
  env?: NodeJS.ProcessEnv
}

/** Remote source rejected by URL, host, spec or commit policy. */
export class SourceSecurityError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SourceSecurityError'
  }
}

function assertAllowedUrl(url: string, allowedHosts: ReadonlyArray<string>): void {
  if (/^(file|ftp|data):/i.test(url) || url.startsWith('/') || url.startsWith('.')) {
    throw new SourceSecurityError('Local/file Git URLs are not allowed')
  }
  const match = /^(?:https?:\/\/|ssh:\/\/|git@)([^/:]+)[/:]/.exec(url)
  if (!match) throw new SourceSecurityError('Unsupported Git URL')
  const host = match[1]!.toLowerCase()
  if (!allowedHosts.map((entry) => entry.toLowerCase()).includes(host)) {
    throw new SourceSecurityError(`Git host is not allowed: ${host}`)
  }
}

function run(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...options.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`${command} timed out`))
    }, options.timeoutMs ?? 120_000)
    timer.unref?.()
    child.stdout.on('data', (chunk) => (stdout += String(chunk)))
    child.stderr.on('data', (chunk) => (stderr += String(chunk)))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(stdout.trim())
      else reject(new Error(`${command} exited ${code}: ${stderr.slice(0, 2000)}`))
    })
  })
}

/** Clone a pinned Git ref; never runs install scripts in the source tree. */
export async function fetchGitSource(
  url: string,
  ref: string,
  options: GitSourceOptions = {}
): Promise<{ directory: string; commit: string; cleanup: () => Promise<void> }> {
  if (!ref || ref.startsWith('-') || ref.includes('\0') || ref.includes('\n') || ref.includes('\r')) {
    throw new SourceSecurityError('Git ref must be a non-empty revision that does not look like an option')
  }
  assertAllowedUrl(url, options.allowedHosts ?? [])
  const directory = await mkdtemp(join(tmpdir(), 'comlino-git-'))
  try {
    await run('git', ['clone', '--filter=blob:none', '--no-checkout', url, directory], {
      timeoutMs: options.timeoutMs,
      env: options.env
    })
    await run('git', ['checkout', '--detach', ref], { cwd: directory, timeoutMs: options.timeoutMs, env: options.env })
    const commit = await run('git', ['rev-parse', 'HEAD'], { cwd: directory, timeoutMs: options.timeoutMs })
    if (!/^[0-9a-f]{40,64}$/.test(commit)) throw new SourceSecurityError('Git did not resolve to an immutable commit')
    return {
      directory,
      commit,
      cleanup: async () => {
        await rm(directory, { recursive: true, force: true })
      }
    }
  } catch (error) {
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
    throw error
  }
}

/** Download an npm tarball with lifecycle scripts disabled. */
export async function fetchNpmSource(
  spec: string,
  destination: string,
  options: { timeoutMs?: number; registry?: string; env?: NodeJS.ProcessEnv } = {}
): Promise<{ archive: string }> {
  if (!/^(@[a-z0-9._-]+\/)?[a-z0-9._-]+(@[^/\s]+)?$/i.test(spec)) {
    throw new SourceSecurityError('Invalid npm package spec')
  }
  const args = ['pack', spec, '--ignore-scripts', '--pack-destination', destination]
  if (options.registry) args.push(`--registry=${options.registry}`)
  const output = await run('npm', args, {
    timeoutMs: options.timeoutMs,
    env: { ...options.env, npm_config_ignore_scripts: 'true' }
  })
  const filename = output.split('\n').filter(Boolean).at(-1)
  if (!filename) throw new Error('npm pack produced no artifact')
  if (filename !== basename(filename) || filename.startsWith('.') || filename.includes('\0')) {
    throw new SourceSecurityError('npm pack returned an unsafe artifact filename')
  }
  return { archive: join(destination, filename) }
}
