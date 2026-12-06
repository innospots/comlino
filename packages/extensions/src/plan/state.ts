/**
 * Desired state and lock file primitives.
 *
 * extensions.yaml stores what the operator wants; extensions.lock.yaml stores the
 * resolved immutable graph. Both are validated and written atomically. Target flags
 * are per admin/portal/standalone deployment.
 */
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { Ajv2020 } from 'ajv/dist/2020.js'
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml'
import type { Realm } from '@comlino/base'
import { writeAtomic } from '../source/archive.js'
import { extensionsStateSchema } from '../manifest/extensions.schema.js'
import { extensionLockSchema } from '../manifest/extension-lock.schema.js'

/** Per-target enable flags in desired state. */
export type TargetFlags = Partial<Record<Realm, boolean>>

/** Operator desired version, targets and configuration. */
export interface DesiredExtension {
  version: string
  targets: TargetFlags
  config?: Record<string, unknown>
}

/** Validated extensions.yaml document. */
export interface DesiredExtensions {
  schemaVersion: '1.0'
  extensions: Record<string, DesiredExtension>
}

/** Supported immutable artifact source kinds. */
export type ExtensionSourceType = 'zip' | 'tgz' | 'git' | 'npm' | 'local'

/** One resolved extension in the deployment lock. */
export interface LockedExtension {
  id: string
  version: string
  digest: string
  source: {
    type: ExtensionSourceType
    uri: string
    commit?: string
    integrity?: string
  }
  targets: Realm[]
  /** Required dependency id -> exact selected version. */
  dependencies: Record<string, string>
}

/** Validated extensions.lock.yaml document. */
export interface ExtensionLock {
  schemaVersion: '1.0'
  revision: string
  extensions: LockedExtension[]
}

const ajv: any = new (Ajv2020 as unknown as new (options: unknown) => unknown)({ allErrors: true, strict: false })
const validateDesired = ajv.compile(extensionsStateSchema)
const validateLock = ajv.compile(extensionLockSchema)

/** Desired/lock validation or persistence error. */
export class StateFileError extends Error {
  constructor(message: string, readonly path?: string) {
    super(message)
    this.name = 'StateFileError'
  }
}

function assertValid(validate: (value: unknown) => boolean, value: unknown, label: string, path?: string): void {
  if (!validate(value)) {
    const errors = (validate as unknown as { errors?: Array<{ instancePath?: string; message?: string }> }).errors ?? []
    throw new StateFileError(
      `${label} is invalid: ${errors.map((error) => `${error.instancePath || '$'} ${error.message ?? ''}`).join('; ')}`,
      path
    )
  }
}

/** Load extensions.yaml, returning an empty document when absent. */
export async function loadDesiredState(path: string): Promise<DesiredExtensions> {
  if (!existsSync(path)) return { schemaVersion: '1.0', extensions: {} }
  const parsed = parseYaml(await readFile(path, 'utf8'))
  assertValid(validateDesired, parsed, 'extensions.yaml', path)
  return parsed as DesiredExtensions
}

/** Validate and atomically write extensions.yaml. */
export async function saveDesiredState(path: string, state: DesiredExtensions): Promise<void> {
  assertValid(validateDesired, state, 'extensions.yaml', path)
  await writeAtomic(path, `${stringifyYaml(state)}`)
}

/** Load extensions.lock.yaml, returning an initial empty lock when absent. */
export async function loadLock(path: string): Promise<ExtensionLock> {
  if (!existsSync(path)) return { schemaVersion: '1.0', revision: 'initial', extensions: [] }
  const parsed = parseYaml(await readFile(path, 'utf8'))
  assertValid(validateLock, parsed, 'extensions.lock.yaml', path)
  return parsed as ExtensionLock
}

/** Validate and atomically write extensions.lock.yaml. */
export async function saveLock(path: string, lock: ExtensionLock): Promise<void> {
  assertValid(validateLock, lock, 'extensions.lock.yaml', path)
  await writeAtomic(path, `${stringifyYaml(lock)}`)
}

/** Set an extension desired version/target flags without mutating the input. */
export function setDesired(
  state: DesiredExtensions,
  id: string,
  input: { version?: string; targets?: TargetFlags; config?: Record<string, unknown> }
): DesiredExtensions {
  const existing = state.extensions[id]
  const next: DesiredExtension = {
    version: input.version ?? existing?.version ?? '0.0.0',
    targets: { ...(existing?.targets ?? {}), ...(input.targets ?? {}) },
    config: input.config ?? existing?.config
  }
  return {
    schemaVersion: '1.0',
    extensions: { ...state.extensions, [id]: next }
  }
}

/** Set an extension desired version/target flags without mutating the input. */
export function setDesiredTarget(
  state: DesiredExtensions,
  id: string,
  target: Realm,
  enabled: boolean
): DesiredExtensions {
  const existing = state.extensions[id]
  if (!existing) throw new StateFileError(`Extension ${id} is not in the desired state`)
  return {
    schemaVersion: '1.0',
    extensions: {
      ...state.extensions,
      [id]: { ...existing, targets: { ...existing.targets, [target]: enabled } }
    }
  }
}

/** Remove an extension from desired state. */
export function removeDesired(state: DesiredExtensions, id: string): DesiredExtensions {
  const extensions = { ...state.extensions }
  delete extensions[id]
  return { schemaVersion: '1.0', extensions }
}

/** Whether an extension is enabled for a target. */
export function enabledFor(extension: DesiredExtension, target: Realm): boolean {
  return extension.targets[target] === true
}

/** Deterministic lock revision derived from the locked extension set. */
export function lockRevision(extensions: ReadonlyArray<LockedExtension>): string {
  const canonical = extensions
    .map((extension) => `${extension.id}@${extension.version}#${extension.digest}`)
    .sort()
    .join('|')
  let hash = 5381
  for (let index = 0; index < canonical.length; index++) {
    hash = ((hash << 5) + hash + canonical.charCodeAt(index)) >>> 0
  }
  return `rev-${hash.toString(16)}`
}

/** Build a deterministic lock from resolved extension entries. */
export function buildLock(extensions: LockedExtension[]): ExtensionLock {
  const sorted = [...extensions].sort((a, b) => a.id.localeCompare(b.id))
  return { schemaVersion: '1.0', revision: lockRevision(sorted), extensions: sorted }
}

/** Default extensions.lock.yaml path below a project root. */
export function lockPathFor(root: string): string {
  return `${root}/config/extensions.lock.yaml`
}

/** Default extensions.yaml path below a project root. */
export function desiredPathFor(root: string): string {
  return `${root}/config/extensions.yaml`
}

export { dirname }
