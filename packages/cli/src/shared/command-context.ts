import { existsSync } from 'node:fs'
import { mkdir,writeFile } from 'node:fs/promises'
import { dirname,join,resolve } from 'node:path'

/** CLI failure carrying the process exit code. */
export class CliError extends Error {
  constructor(message: string, readonly exitCode: number) {
    super(message)
    this.name = 'CliError'
  }
}

/** Normalized global + command-specific options passed to runCommand. */
export interface CommandContext {
  /** Explicit application/workspace root; otherwise discovered from cwd. */
  root?: string
  /** Emit machine-readable JSON on stdout. */
  json: boolean
  /** Configuration profile used by config/db/extension commands. */
  profile: string
  /** Invocation directory. */
  cwd: string
  [key: string]: unknown
}

export async function emit(context: CommandContext, value: unknown, text?: string): Promise<void> {
  if (context.json) {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
  } else if (text) {
    process.stdout.write(`${text}\n`)
  } else {
    process.stdout.write(`${typeof value === 'string' ? value : JSON.stringify(value, null, 2)}\n`)
  }
}

function findRoot(start: string): string {
  let current = resolve(start)
  let packageRoot: string | undefined
  while (true) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) return current
    if (!packageRoot && existsSync(join(current, 'package.json'))) packageRoot = current
    const parent = dirname(current)
    if (parent === current) {
      if (packageRoot) return packageRoot
      throw new CliError('Could not find a workspace root; pass --root <dir>', 2)
    }
    current = parent
  }
}

export function rootOf(context: CommandContext): string {
  return context.root ? resolve(context.root) : findRoot(context.cwd)
}

export function assertOneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  field: string,
  fallback: T
): T {
  const resolved = value ?? fallback
  if (!allowed.includes(resolved as T)) throw new CliError(`Invalid ${field}: ${resolved}`, 2)
  return resolved as T
}

export async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, content, { mode: 0o600 })
}

export const CLI_VERSION = '0.2.0'

export const TEST_DRIVERS = ['sqlite', 'mysql', 'postgresql'] as const
