/**
 * Structured Pino logging, request/task ALS context and mandatory redaction.
 *
 * Technical logs are not business audit. Request/response bodies are not logged by
 * default; secret-shaped keys are always redacted and configuration cannot disable
 * the mandatory rules.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { Writable } from 'node:stream'
import pino, { type Logger as PinoLogger } from 'pino'
import { Service } from 'cordis'
import type { Context } from 'cordis'

/** Dynamic request/task data propagated to every log line via ALS. */
export interface LogContext {
  requestId?: string
  traceId?: string
  executionId?: string
  userId?: string
  tenantId?: string
  workspaceId?: string
  projectId?: string
  applicationId?: string
  realm?: string
  instanceId?: string
  locale?: string
}

const storage = new AsyncLocalStorage<LogContext>()

/** Read the current ALS logging context, if any. */
export function currentLogContext(): LogContext | undefined {
  return storage.getStore()
}

/** Run a function with request-scoped logging context. */
export function withLogContext<T>(context: LogContext, fn: () => T): T {
  return storage.run({ ...storage.getStore(), ...context }, fn)
}

/** Pino logging options; mandatory redaction cannot be disabled. */
export interface LoggingOptions {
  level?: 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'
  format?: 'pretty' | 'json'
  /** Additional redaction paths on top of mandatory defaults. */
  redact?: string[]
  applicationId?: string
  realm?: string
  instanceId?: string
  /** Test hook: custom destination; production uses stdout. */
  destination?: Writable
  /** Test hook: capture lines in memory. */
  memory?: boolean
}

/**
 * Mandatory redaction rules. Configuration can add paths but cannot disable
 * these, matching the "force redaction" requirement.
 */
export const MANDATORY_REDACT_PATHS: ReadonlyArray<string> = [
  'password',
  '*.password',
  '*.*.password',
  'token',
  '*.token',
  '*.*.token',
  'secret',
  '*.secret',
  '*.*.secret',
  'apiKey',
  '*.apiKey',
  '*.*.apiKey',
  'accessToken',
  '*.accessToken',
  '*.*.accessToken',
  'refreshToken',
  '*.refreshToken',
  '*.*.refreshToken',
  'clientSecret',
  '*.clientSecret',
  '*.*.clientSecret',
  'client_secret',
  '*.client_secret',
  '*.*.client_secret',
  'access_token',
  '*.access_token',
  '*.*.access_token',
  'refresh_token',
  '*.refresh_token',
  '*.*.refresh_token',
  'authorization',
  '*.authorization',
  'req.headers.authorization',
  'cookie',
  '*.cookie',
  'req.headers.cookie',
  'privateKey',
  '*.privateKey',
  'credential',
  '*.credential'
]

const SENSITIVE_KEY =
  /^(password|passwd|pwd|secret|token|access[-_]?token|refresh[-_]?token|id[-_]?token|authorization|cookie|set[-_]?cookie|api[-_]?key|private[-_]?key|client[-_]?secret|credential|session[-_]?hash)$/i

/**
 * Recursively sanitise an object for logging/audit. Handles arrays, cycles and
 * bounded depth. Secret values are replaced, never truncated (truncation can
 * still leak fragments).
 */
export function sanitizeForLog(value: unknown, options: { maxDepth?: number; maxArray?: number } = {}): unknown {
  const maxDepth = options.maxDepth ?? 8
  const maxArray = options.maxArray ?? 100
  const seen = new WeakSet<object>()
  const walk = (current: unknown, depth: number): unknown => {
    if (depth > maxDepth) return '[MAX_DEPTH]'
    if (current === null || current === undefined) return current
    if (typeof current === 'string') return current.length > 2000 ? `${current.slice(0, 2000)}…` : current
    if (typeof current === 'number' || typeof current === 'boolean') return current
    if (typeof current === 'bigint') return current.toString()
    if (typeof current === 'function' || typeof current === 'symbol') return '[UNSUPPORTED]'
    if (current instanceof Date) return current.toISOString()
    if (current instanceof Error) {
      return { name: current.name, message: current.message, stack: current.stack }
    }
    if (typeof current === 'object') {
      if (seen.has(current)) return '[CIRCULAR]'
      seen.add(current)
      if (Array.isArray(current)) {
        return current.slice(0, maxArray).map((item) => walk(item, depth + 1))
      }
      const result: Record<string, unknown> = {}
      for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
        result[key] = SENSITIVE_KEY.test(key) ? '[REDACTED]' : walk(child, depth + 1)
      }
      return result
    }
    return String(current)
  }
  return walk(value, 0)
}

/** Scoped logger facade shared by framework components. */
export interface ScopedLogger {
  trace(obj: Record<string, unknown> | string, message?: string): void
  debug(obj: Record<string, unknown> | string, message?: string): void
  info(obj: Record<string, unknown> | string, message?: string): void
  warn(obj: Record<string, unknown> | string, message?: string): void
  error(obj: Record<string, unknown> | string, message?: string): void
  fatal(obj: Record<string, unknown> | string, message?: string): void
  child(bindings: Record<string, unknown>): ScopedLogger
  /** Underlying Pino logger for Fastify integration. */
  readonly raw: PinoLogger
}

function wrap(logger: PinoLogger): ScopedLogger {
  return {
    trace: (obj, message) => logger.trace(obj, message),
    debug: (obj, message) => logger.debug(obj, message),
    info: (obj, message) => logger.info(obj, message),
    warn: (obj, message) => logger.warn(obj, message),
    error: (obj, message) => logger.error(obj, message),
    fatal: (obj, message) => logger.fatal(obj, message),
    child: (bindings) => wrap(logger.child(bindings)),
    get raw() {
      return logger
    }
  }
}

/**
 * Cordis logging service. One Pino instance per process; components receive
 * scoped children, never their own engines.
 */
export class LoggingService extends Service {
  static provide = 'logging'
  private readonly logger: PinoLogger
  private readonly memoryLines: string[] | undefined

  constructor(ctx: Context, options: LoggingOptions = {}) {
    super(ctx, 'logging')
    const lines: string[] | undefined = options.memory ? [] : undefined
    this.memoryLines = lines
    const destination =
      options.destination ??
      (lines
        ? new Writable({
            write(chunk, _encoding, callback) {
              lines.push(String(chunk).trim())
              callback()
            }
          })
        : process.stdout)
    this.logger = pino(
      {
        level: options.level ?? 'info',
        base: {
          applicationId: options.applicationId,
          realm: options.realm,
          instanceId: options.instanceId,
          pid: process.pid
        },
        redact: {
          paths: [...MANDATORY_REDACT_PATHS, ...(options.redact ?? [])],
          censor: '[REDACTED]'
        },
        mixin() {
          const context = storage.getStore()
          return context ? { ...context } : {}
        },
        formatters: {
          level(label) {
            return { level: label }
          }
        },
        timestamp: pino.stdTimeFunctions.isoTime
      },
      destination
    )
  }

  /** Scoped logger, typically `ctx.logging.get('crm.customer')`. */
  get(component: string): ScopedLogger {
    return wrap(this.logger.child({ component }))
  }

  child(bindings: Record<string, unknown>): ScopedLogger {
    return wrap(this.logger.child(sanitizeForLog(bindings) as Record<string, unknown>))
  }

  get raw(): PinoLogger {
    return this.logger
  }

  setLevel(level: NonNullable<LoggingOptions['level']>): void {
    this.logger.level = level
  }

  /** Captured JSON lines when `memory` was enabled (tests/diagnostics). */
  getMemoryLines(): ReadonlyArray<string> {
    return this.memoryLines ?? []
  }

  async flush(): Promise<void> {
    await new Promise<void>((resolve) => this.logger.flush(() => resolve()))
  }
}
