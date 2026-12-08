/**
 * Application composition root and lifecycle.
 *
 * Owns the Cordis Context, contribution freeze, component graph, readiness,
 * draining and reverse-order disposal. Business code never registers Fastify
 * routes or creates another DI container.
 */
import { Context } from 'cordis'
import type { Fiber } from 'cordis'
import type { Realm } from '@comlino/base'
import type { ConfigService } from '../config/index.js'
import type { LoggingService } from '../logging/index.js'
import type { I18nService } from '../i18n/index.js'
import type { SecurityService } from '../security/index.js'
import type { CacheService } from '../cache/index.js'
import type { StorageService } from '../storage/index.js'
import type { SchedulerService } from '../scheduler/index.js'
import type { CordisEventBus } from '../events/index.js'
import type { DatabaseService } from '../database/service.js'
import { ReadinessService } from './readiness.js'
import {
  ContributionRegistry,
  type ContributionSnapshot,
  type ContributionSource
} from './contributions.js'
import {
  createCoreComponents,
  type ComlinoComponentDefinition,
  type CoreComponentOptions
} from './core-components.js'
import './context.js'

/** Explicit application lifecycle phase. */
export type ApplicationPhase = 'created' | 'collecting' | 'starting' | 'ready' | 'draining' | 'stopped' | 'failed'

/** Application composition options. */
export interface ApplicationOptions {
  /** Stable application identifier used by logs, audit and data isolation. */
  applicationId: string
  /** Identity domain; Admin and Portal must not share tokens or keys. */
  realm: Realm
  /** Deployment target. Admin/portal contributions are filtered per target. */
  target: Realm
  /** Validated configuration service for this application. */
  config: ConfigService
  /** Start-phase declaration sources from presets, Console and extensions. */
  sources?: ReadonlyArray<ContributionSource>
  /** Pre-built registry; when omitted the app creates one. */
  registry?: ContributionRegistry
  /** Runtime components from presets, Console and installed extensions. */
  components?: ReadonlyArray<ComlinoComponentDefinition>
  /** Standard technical component options (database/security/storage/...). */
  core?: Omit<CoreComponentOptions, 'config' | 'applicationId' | 'realm' | 'target'>
  /** Disable the standard technical components (tests/minimal apps). */
  coreServices?: boolean
  /** Per-component disposal timeout; default 10s. */
  shutdownTimeoutMs?: number
}

/** Structured diagnostics for health/CLI reporting. */
export interface ApplicationDiagnostics {
  applicationId: string
  realm: Realm
  target: Realm
  phase: ApplicationPhase
  startedAt?: Date
  components: Array<{ id: string; version?: string; provides: string[]; state: number }>
  contributions: {
    resources: number
    entities: number
    migrations: number
    statusCodes: number
    pages: number
    modules: number
  }
  readiness?: Awaited<ReturnType<ReadinessService['report']>>
}

class TimeoutError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TimeoutError'
  }
}

/**
 * Application composition root. It owns the Cordis context, the ordered
 * component graph and the start/drain/dispose lifecycle. Business code never
 * registers Fastify routes or creates its own DI container.
 */
export class ComlinoApplication {
  readonly applicationId: string
  readonly realm: Realm
  readonly target: Realm
  readonly config: ConfigService
  readonly registry: ContributionRegistry
  private readonly options: ApplicationOptions
  private ctxInstance: Context | undefined
  private snapshotValue: ContributionSnapshot | undefined
  private phaseValue: ApplicationPhase = 'created'
  private readonly fibers: Array<{ id: string; fiber: Fiber & PromiseLike<Fiber>; definition: ComlinoComponentDefinition }> = []
  private readonly disposers: Array<() => void | Promise<void>> = []
  private readonly drainHooks: Array<() => void | Promise<void>> = []
  private readonly startErrors: Array<{ id: string; error: unknown }> = []
  private readonly startPending: Array<Promise<void>> = []
  /** Rejects as soon as any component fails, so startup never hangs on dependents. */
  private failStart: ((error: unknown) => void) | undefined
  private startedAtValue: Date | undefined

  constructor(options: ApplicationOptions) {
    this.options = options
    this.applicationId = options.applicationId
    this.realm = options.realm
    this.target = options.target
    this.config = options.config
    this.registry = options.registry ?? new ContributionRegistry(options.target)
  }

  /** Current lifecycle phase; exposed for diagnostics and tests. */
  get phase(): ApplicationPhase {
    return this.phaseValue
  }

  /** Cordis context after start; throws before startup. */
  get ctx(): Context {
    if (!this.ctxInstance) throw new Error('Application has not started')
    return this.ctxInstance
  }

  /** Frozen contribution catalog; available after collection. */
  get snapshot(): ContributionSnapshot {
    if (!this.snapshotValue) throw new Error('Contributions are not frozen yet')
    return this.snapshotValue
  }

  get startedAt(): Date | undefined {
    return this.startedAtValue
  }

  /** Register a drain callback (executed in reverse order before disposal). */
  onDrain(hook: () => void | Promise<void>): () => void {
    this.drainHooks.push(hook)
    return () => {
      const index = this.drainHooks.indexOf(hook)
      if (index >= 0) this.drainHooks.splice(index, 1)
    }
  }

  /** Add a readiness check; returns a disposer that removes it. */
  addReadinessCheck(
    check: Parameters<ReadinessService['add']>[0]
  ): () => void {
    return (this.ctx.get('readiness') as ReadinessService).add(check)
  }

  /**
   * Collect contributions and start all components.
   *
   * Failure in collection never reaches listening; a failed component start
   * disposes already-started components in reverse order.
   */
  async start(): Promise<void> {
    if (this.phaseValue !== 'created') throw new Error(`Cannot start application in phase ${this.phaseValue}`)
    this.phaseValue = 'collecting'
    try {
      if (!this.registry.isFrozen) {
        for (const source of this.options.sources ?? []) await this.registry.collect(source)
      }
      this.snapshotValue = this.registry.isFrozen
        ? this.snapshotValue ?? this.registry.snapshot
        : this.registry.freeze()
      if (!this.snapshotValue) {
        throw new Error('Contribution registry is frozen but has no snapshot')
      }
      this.phaseValue = 'starting'

      const ctx = new Context()
      this.ctxInstance = ctx
      const provide = (name: string, value: unknown) => {
        const dispose = ctx.provide(name, value)
        this.disposers.push(() => dispose())
      }
      const application = this
      provide('config', this.config)
      provide('contributions', this.snapshotValue)
      provide('comlino', Object.freeze({
        applicationId: this.applicationId,
        realm: this.realm,
        target: this.target,
        get phase() {
          return application.phaseValue
        }
      }))
      ctx.emit('comlino/starting')

      const readinessFiber = ctx.use(ReadinessService)
      await readinessFiber
      const readiness = ctx.get('readiness') as ReadinessService

      const components = this.resolveComponents(ctx)
      // A failed component never provides its services, so components that
      // inject them stay pending forever. Race the readiness wait against the
      // first failure so startup fails closed instead of hanging. The rejection
      // handler is installed before any fiber starts to avoid a lost race.
      const failed = new Promise<never>((_resolve, reject) => {
        this.failStart = reject
      })
      void failed.catch(() => undefined)
      for (const definition of components) {
        const component = this.wrapComponent(definition)
        const fiber = ctx.use(component, definition.config)
        this.fibers.push({ id: definition.id, fiber, definition })
      }
      try {
        await Promise.race([
          (async () => {
            await Promise.all(this.fibers.map((entry) => entry.fiber))
            // Cordis fiber.await can resolve before an async component callback
            // finishes; wait for our own apply promises to close that race.
            await Promise.allSettled(this.startPending)
          })(),
          failed
        ])
      } finally {
        this.failStart = undefined
        this.startPending.length = 0
      }
      if (this.startErrors.length > 0) {
        throw this.startErrors[0]!.error
      }
      for (const entry of this.fibers) {
        for (const service of entry.definition.provides ?? []) {
          if (!ctx.get(service)) {
            throw new Error(`Component ${entry.id} declared service ${service} but did not provide it`)
          }
        }
      }
      readiness.add({
        id: 'components.active',
        critical: true,
        check: () => this.fibers.every((entry) => entry.fiber.state === 2)
      })
      this.startedAtValue = new Date()
      this.phaseValue = 'ready'
      ctx.emit('comlino/ready')
    } catch (error) {
      this.phaseValue = 'failed'
      try {
        await this.disposeAll()
      } catch {
        // Preserve the original failure.
      }
      throw error
    }
  }

  /** Stop accepting work, drain and dispose in reverse dependency order. */
  async stop(): Promise<void> {
    if (this.phaseValue === 'stopped') return
    if (this.phaseValue === 'created') {
      this.phaseValue = 'stopped'
      return
    }
    this.phaseValue = 'draining'
    const ctx = this.ctxInstance
    ctx?.emit('comlino/draining')
    const readiness = ctx?.get('readiness') as ReadinessService | undefined
    readiness?.drain()
    for (const hook of [...this.drainHooks].reverse()) {
      try {
        await hook()
      } catch {
        // Drain hooks must not prevent other resources from being released.
      }
    }
    try {
      await this.disposeAll()
    } finally {
      this.phaseValue = 'stopped'
      this.ctxInstance?.emit('comlino/stopped')
    }
  }

  /** Structured diagnostics for health endpoints, CLI and tests. */
  async diagnostics(): Promise<ApplicationDiagnostics> {
    const ctx = this.ctxInstance
    const readiness = ctx?.get('readiness') as ReadinessService | undefined
    return {
      applicationId: this.applicationId,
      realm: this.realm,
      target: this.target,
      phase: this.phaseValue,
      startedAt: this.startedAtValue,
      components: this.fibers.map((entry) => ({
        id: entry.id,
        version: entry.definition.version,
        provides: [...(entry.definition.provides ?? [])],
        state: entry.fiber.state
      })),
      contributions: {
        resources: this.snapshotValue?.resources.length ?? 0,
        entities: this.snapshotValue?.entities.length ?? 0,
        migrations: this.snapshotValue?.migrations.length ?? 0,
        statusCodes: this.snapshotValue?.statusCodes.length ?? 0,
        pages: this.snapshotValue?.pages.length ?? 0,
        modules: this.snapshotValue?.modules.length ?? 0
      },
      readiness: readiness ? await readiness.report() : undefined
    }
  }

  private resolveComponents(ctx: Context): ComlinoComponentDefinition[] {
    const custom = [...(this.options.components ?? [])]
    const core =
      this.options.coreServices === false
        ? []
        : createCoreComponents(
            {
              config: this.config,
              applicationId: this.applicationId,
              realm: this.realm,
              target: this.target,
              ...(this.options.core ?? {})
            },
            this.snapshot
          )
    const all = [...core, ...custom]
    const ids = new Set<string>()
    for (const definition of all) {
      if (!definition.id) throw new Error('Component id is required')
      if (ids.has(definition.id)) throw new Error(`Duplicate component id: ${definition.id}`)
      ids.add(definition.id)
      if (definition.targets && !definition.targets.includes(this.target)) continue
    }
    const active = all
      .filter((definition) => !definition.targets || definition.targets.includes(this.target))
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0))
    const byService = new Map<string, ComlinoComponentDefinition>()
    for (const definition of active) {
      for (const service of definition.provides ?? []) {
        if (byService.has(service)) {
          throw new Error(`Duplicate service provider ${service}: ${byService.get(service)!.id} and ${definition.id}`)
        }
        byService.set(service, definition)
      }
    }
    // Validate that every inject target is either app-provided or provided by
    // an active component; unknown injection is a startup error.
    const appProvided = new Set(['config', 'contributions', 'comlino', 'readiness'])
    for (const definition of active) {
      for (const dependency of definition.inject ?? []) {
        if (!appProvided.has(dependency) && !byService.has(dependency)) {
          throw new Error(`Component ${definition.id} injects unknown service ${dependency}`)
        }
      }
    }
    // Topological order with cycle detection.
    const ordered: ComlinoComponentDefinition[] = []
    const visiting = new Set<string>()
    const visited = new Set<string>()
    const visit = (definition: ComlinoComponentDefinition): void => {
      if (visited.has(definition.id)) return
      if (visiting.has(definition.id)) {
        throw new Error(`Component dependency cycle at ${definition.id}`)
      }
      visiting.add(definition.id)
      for (const dependency of definition.inject ?? []) {
        const provider = byService.get(dependency)
        if (provider) visit(provider)
      }
      visiting.delete(definition.id)
      visited.add(definition.id)
      ordered.push(definition)
    }
    for (const definition of active) visit(definition)
    void ctx
    return ordered
  }

  private wrapComponent(definition: ComlinoComponentDefinition): ((ctx: Context, config?: unknown) => unknown) & {
    inject?: string[]
    name?: string
  } {
    const app = this
    let markReady!: () => void
    let markFailed!: (error: unknown) => void
    const ready = new Promise<void>((resolve, reject) => {
      markReady = resolve
      markFailed = reject
    })
    // Avoid an unhandled rejection; allSettled observes the failure below.
    void ready.catch(() => undefined)
    this.startPending.push(ready)
    const component = function comlinoComponent(ctx: Context, config?: unknown) {
      // Cordis treats the returned value as an effect; ctx.effect also works
      // for async initialization and is the explicit lifecycle contract.
      return ctx.effect(async () => {
        try {
          const cleanup = await definition.apply(
            ctx,
            {
              applicationId: app.applicationId,
              realm: app.realm,
              target: app.target
            },
            config
          )
          markReady()
          return typeof cleanup === 'function' ? cleanup : () => undefined
        } catch (error) {
          app.startErrors.push({ id: definition.id, error })
          // Fail startup immediately: dependents of this component's services
          // would otherwise wait forever for a provider that never arrives.
          app.failStart?.(error)
          markFailed(error)
          throw error
        }
      }, `comlino-component:${definition.id}`)
    }
    if (definition.inject) component.inject = [...definition.inject]
    try {
      Object.defineProperty(component, 'name', { value: `comlino:${definition.id}`, configurable: true })
    } catch {
      // Function name is cosmetic; ignore in constrained runtimes.
    }
    return component
  }

  private async disposeAll(): Promise<void> {
    const timeoutMs = this.options.shutdownTimeoutMs ?? 10_000
    const fibers = [...this.fibers].reverse()
    this.fibers.length = 0
    for (const entry of fibers) {
      try {
        await withTimeout(entry.fiber.dispose(), timeoutMs, `Disposing component ${entry.id} timed out`)
      } catch (error) {
        // Continue releasing other resources; the caller decides exit status.
      }
    }
    for (const dispose of this.disposers.splice(0).reverse()) {
      try {
        await withTimeout(Promise.resolve(dispose()), timeoutMs, 'Disposing application service timed out')
      } catch {
        // Continue.
      }
    }
    try {
      await withTimeout(
        Promise.resolve(this.ctxInstance?.get('logging')?.flush?.()),
        timeoutMs,
        'Flushing application logs timed out'
      )
    } catch {
      // Logging must not prevent the remaining shutdown sequence.
    }
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new TimeoutError(message)), timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export type { LoggingService, I18nService, SecurityService, CacheService, StorageService, SchedulerService, DatabaseService }
