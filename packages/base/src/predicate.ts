import { CommonCodes } from './status.js'
import { ValidationError } from './exception.js'
import type { Predicate } from './context.js'

/** 结构化谓词允许的标量值。 */
export type PredicateValue = string | number | boolean

/** 谓词的字段白名单和复杂度限制。 */
export interface PredicateOptions {
  /** Maximum nesting depth; protects against adversarial policy trees. */
  maxDepth?: number
  /** Maximum number of nodes in the tree. */
  maxNodes?: number
  /** Allowed field names. When omitted all safe identifiers are allowed. */
  fields?: ReadonlyArray<string>
}

const FIELD_PATTERN = /^[A-Za-z_][A-Za-z0-9_.]{0,63}$/
const DEFAULT_MAX_DEPTH = 8
const DEFAULT_MAX_NODES = 128

function fail(message: string): never {
  throw new ValidationError([{ field: 'predicate', code: 'INVALID_PREDICATE', message }], CommonCodes.INVALID_ARGUMENT)
}

/**
 * Validate a structured data-policy predicate. This prevents arbitrary SQL
 * from ever entering the persistence layer.
 */
export function validatePredicate(input: unknown, options: PredicateOptions = {}): Predicate {
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH
  const maxNodes = options.maxNodes ?? DEFAULT_MAX_NODES
  const allowed = options.fields ? new Set(options.fields) : undefined
  let nodes = 0

  const visit = (value: unknown, depth: number): Predicate => {
    if (depth > maxDepth) fail('Predicate is nested too deeply')
    if (++nodes > maxNodes) fail('Predicate has too many nodes')
    if (!value || typeof value !== 'object') fail('Predicate node must be an object')
    const record = value as Record<string, unknown>
    if (record.op === 'and' || record.op === 'or') {
      if (!Array.isArray(record.children)) fail('Logical predicate requires a children array')
      // An empty AND is the framework tautology; empty OR would deny
      // everything and is rejected as a policy authoring error.
      if (record.op === 'or' && record.children.length === 0) fail('OR predicate requires children')
      return {
        op: record.op,
        children: Object.freeze(record.children.map((child) => visit(child, depth + 1)))
      }
    }
    const field = record.field
    const op = record.op
    if (typeof field !== 'string' || !FIELD_PATTERN.test(field)) fail('Predicate field is invalid')
    if (allowed && !allowed.has(field)) fail(`Predicate field "${field}" is not allowed`)
    if (op !== 'eq' && op !== 'in' && op !== 'lt' && op !== 'lte' && op !== 'gt' && op !== 'gte') {
      fail('Unsupported predicate operator')
    }
    if (!Array.isArray(record.values) || record.values.length === 0) fail('Predicate values are required')
    if (record.values.length > 1000) fail('Predicate has too many values')
    const values: PredicateValue[] = []
    for (const item of record.values) {
      if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') {
        fail('Predicate values must be scalar')
      }
      values.push(item)
    }
    if (op !== 'in' && values.length !== 1) fail('Scalar predicate requires exactly one value')
    return { field, op, values: Object.freeze(values) }
  }

  return visit(input, 0)
}

/** Combine predicates with AND. Empty input yields a tautology. */
export function mergePredicates(...predicates: ReadonlyArray<Predicate | undefined>): Predicate {
  const children = predicates.filter((value): value is Predicate => value !== undefined)
  if (children.length === 0) return Object.freeze({ op: 'and', children: [] })
  if (children.length === 1) return children[0]!
  return Object.freeze({ op: 'and', children: Object.freeze(children) })
}

/** Evaluate a predicate against an in-memory row (used by tests and adapters). */
export function evaluatePredicate(predicate: Predicate, row: Readonly<Record<string, unknown>>): boolean {
  if ('children' in predicate) {
    return predicate.op === 'and'
      ? predicate.children.every((child) => evaluatePredicate(child, row))
      : predicate.children.some((child) => evaluatePredicate(child, row))
  }
  const actual = readField(row, predicate.field)
  return predicate.values.some((expected) => compare(actual, expected, predicate.op))
}

function readField(row: Readonly<Record<string, unknown>>, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object') return (current as Record<string, unknown>)[key]
    return undefined
  }, row)
}

function compare(actual: unknown, expected: PredicateValue, op: 'eq' | 'in' | 'lt' | 'lte' | 'gt' | 'gte'): boolean {
  if (op === 'eq' || op === 'in') return actual === expected
  if (typeof actual !== 'number' && typeof actual !== 'string') return false
  if (typeof expected !== 'number' && typeof expected !== 'string' && typeof expected !== 'boolean') return false
  switch (op) {
    case 'lt':
      return actual < expected
    case 'lte':
      return actual <= expected
    case 'gt':
      return actual > expected
    case 'gte':
      return actual >= expected
  }
}

/** Collect all fields referenced by a predicate. */
export function predicateFields(predicate: Predicate, result: Set<string> = new Set()): Set<string> {
  if ('children' in predicate) {
    for (const child of predicate.children) predicateFields(child, result)
  } else {
    result.add(predicate.field)
  }
  return result
}

/** Conservative intersection used for the first field-policy version. */
export function intersectFieldPolicies(
  ...policies: ReadonlyArray<Readonly<Record<string, 'omit' | 'mask' | 'read'>>>
): Record<string, 'omit' | 'mask' | 'read'> {
  const rank = { read: 0, mask: 1, omit: 2 } as const
  const result: Record<string, 'omit' | 'mask' | 'read'> = {}
  for (const policy of policies) {
    for (const [field, access] of Object.entries(policy)) {
      const current = result[field]
      if (!current || rank[access] > rank[current]) result[field] = access
    }
  }
  return result
}
