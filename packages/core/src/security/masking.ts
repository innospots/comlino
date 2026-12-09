/**
 * Field masking, recursive field policies and secret redaction.
 *
 * Masking is a presentation defence, not a replacement for authorization. SECRET
 * fields are omitted by default; unknown sensitive shapes fail closed.
 */
import type { FieldAccess } from '@comlino/base'

/** Supported masking strategies. */
export type MaskingType = 'email' | 'phone' | 'name' | 'id' | 'generic' | 'secret'

/** Mask an email while preserving the domain shape. */
export function maskEmail(value: string): string {
  const at = value.lastIndexOf('@')
  if (at <= 0) return maskGeneric(value)
  const local = value.slice(0, at)
  const domain = value.slice(at + 1)
  const visible = local.length > 2 ? local[0] ?? '' : ''
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}@${domain}`
}

/** Mask a phone number, keeping the first three and last four digits. */
export function maskPhone(value: string): string {
  const digits = value.trim()
  if (digits.length <= 7) return '*'.repeat(Math.max(3, digits.length))
  return `${digits.slice(0, 3)}${'*'.repeat(Math.max(3, digits.length - 7))}${digits.slice(-4)}`
}

/** Generic masking never reveals short strings in full. */
export function maskGeneric(value: string): string {
  if (value.length <= 4) return '*'.repeat(Math.max(4, value.length))
  if (value.length <= 8) return `${value[0]}${'*'.repeat(value.length - 2)}${value[value.length - 1]}`
  return `${value.slice(0, 2)}${'*'.repeat(Math.min(12, value.length - 4))}${value.slice(-2)}`
}

/** Mask one value using a named strategy; short values are never fully exposed. */
export function maskValue(type: MaskingType, value: unknown): unknown {
  if (value === null || value === undefined) return value
  if (typeof value !== 'string') return '***'
  switch (type) {
    case 'email':
      return maskEmail(value)
    case 'phone':
      return maskPhone(value)
    case 'secret':
      return '[REDACTED]'
    case 'name': {
      if (value.length <= 1) return '*'
      return `${value[0]}${'*'.repeat(Math.max(1, value.length - 1))}`
    }
    case 'id':
    case 'generic':
      return maskGeneric(value)
  }
}

const SENSITIVE_FIELD =
  /^(password|passwd|pwd|secret|token|authorization|cookie|api[-_]?key|private[-_]?key|credential|session[-_]?hash|secret[-_]?hash|token[-_]?hash)$/i

/**
 * Objects whose contents are not addressable as named fields.
 *
 * A field policy names properties such as `email` or `tenantId`; it has nothing to
 * say about a `Date`'s internal slots. Treating these as plain objects rebuilt them
 * as `{}` (a `Date` has no enumerable own properties), which corrupted every
 * timestamp in a resource response.
 */
function isOpaqueValue(value: object): boolean {
  return (
    value instanceof Date ||
    value instanceof RegExp ||
    value instanceof Map ||
    value instanceof Set ||
    value instanceof Error ||
    ArrayBuffer.isView(value) ||
    value instanceof ArrayBuffer
  )
}

/**
 * Apply a field policy to an object or array. Policies are applied recursively;
 * unknown nested objects inherit the parent field decision. Values classified
 * as SECRET are always omitted regardless of policy.
 */
export function applyFieldPolicy<T>(
  value: T,
  policy: Readonly<Record<string, FieldAccess>>,
  options: {
    maskTypes?: Readonly<Record<string, MaskingType>>
    omitSecrets?: boolean
    /**
     * Field names this response is *declared* to carry on purpose.
     *
     * Name-based secret detection exists to catch an accidentally serialized
     * `secretHash`/`tokenHash`. A route whose job is to hand the caller a
     * credential it just minted (an invitation token, a fresh API key) must be
     * able to say so; otherwise the value is silently dropped and the feature
     * cannot work at all.
     */
    allowSecretFields?: ReadonlyArray<string>
  } = {}
): T {
  const omitSecrets = options.omitSecrets ?? true
  const allowed = new Set(options.allowSecretFields ?? [])
  const walk = (current: unknown, path: string): unknown => {
    if (current === null || current === undefined) return current
    if (Array.isArray(current)) return current.map((item, index) => walk(item, `${path}[${index}]`))
    if (typeof current !== 'object') return current
    // Container types whose contents are not named fields. A `Date` has no
    // enumerable own properties, so rebuilding it key by key emitted `{}` and
    // silently destroyed every timestamp in a resource response. Other objects
    // (including entity instances) are still walked, because masking must apply
    // to whatever a handler returns.
    if (isOpaqueValue(current)) return current
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
      const fieldPath = path ? `${path}.${key}` : key
      const direct = policy[fieldPath] ?? policy[key]
      const isSecret = omitSecrets && SENSITIVE_FIELD.test(key) && !allowed.has(fieldPath) && !allowed.has(key)
      if (direct === 'omit' || isSecret) continue
      if (direct === 'mask') {
        const inferred: MaskingType = /email/i.test(key) ? 'email' : /phone|mobile/i.test(key) ? 'phone' : 'generic'
        result[key] = maskValue(options.maskTypes?.[fieldPath] ?? options.maskTypes?.[key] ?? inferred, child)
        continue
      }
      result[key] = walk(child, fieldPath)
    }
    return result
  }
  return walk(value, '') as T
}

/** Deep redaction of secret-shaped keys for logs, errors and cache entries. */
export function redactSecrets<T>(value: T, maxDepth = 8): T {
  const seen = new WeakSet<object>()
  const walk = (current: unknown, depth: number): unknown => {
    if (depth > maxDepth) return '[MAX_DEPTH]'
    if (current === null || current === undefined) return current
    if (typeof current === 'string') return current
    if (typeof current !== 'object') return current
    if (seen.has(current)) return '[CIRCULAR]'
    seen.add(current)
    if (Array.isArray(current)) return current.map((item) => walk(item, depth + 1))
    const result: Record<string, unknown> = {}
    for (const [key, child] of Object.entries(current as Record<string, unknown>)) {
      result[key] = SENSITIVE_FIELD.test(key) ? '[REDACTED]' : walk(child, depth + 1)
    }
    return result
  }
  return walk(value, 0) as T
}
