/**
 * 62-bit Snowflake + fixed-width Base36 entity identifiers.
 *
 * Layout (62 bits):
 *   41 bit millisecond timestamp (custom epoch)
 *    5 bit datacenter id
 *    5 bit worker id
 *   11 bit sequence
 *
 * Encoded as exactly 12 lowercase Base36 characters. With a fixed 3-character
 * business prefix the generated id is 16 characters:
 *
 *   usr_0k3m9q2xlpab
 *
 * Database primary/foreign-key columns are VARCHAR(32) (power of two). The
 * generated value itself is fixed at 16 characters.
 *
 * Ordering: the timestamp occupies the high bits, so numeric and Base36
 * lexicographic order follow time. Within one process, same-millisecond ids
 * increment the sequence and stay strictly monotonic. Clock rollback is handled
 * explicitly (reuse-last by default, throw optionally). Across processes,
 * datacenter/worker ids must be unique; ordering is time-bucket ordered, not a
 * global generation sequence.
 */
import { randomBytes } from 'node:crypto'

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
const BASE = 36n
export const ID_PREFIX_LENGTH = 3
export const BASE36_ID_LENGTH = 12
/** 3 prefix + '_' + 12 Base36 = 16 generated characters. */
export const ENTITY_ID_VALUE_LENGTH = ID_PREFIX_LENGTH + 1 + BASE36_ID_LENGTH
/** Power-of-two database column length for primary and foreign key columns. */
export const ENTITY_ID_MAX_LENGTH = 32

export const SNOWFLAKE_TIMESTAMP_BITS = 41
export const SNOWFLAKE_DATACENTER_BITS = 5
export const SNOWFLAKE_WORKER_BITS = 5
export const SNOWFLAKE_SEQUENCE_BITS = 11
export const SNOWFLAKE_TOTAL_BITS = 62
export const SNOWFLAKE_SEQUENCE_MAX = (1 << SNOWFLAKE_SEQUENCE_BITS) - 1
export const SNOWFLAKE_NODE_MAX = (1 << (SNOWFLAKE_DATACENTER_BITS + SNOWFLAKE_WORKER_BITS)) - 1
/** Comlino epoch: 2024-01-01T00:00:00.000Z. */
export const DEFAULT_SNOWFLAKE_EPOCH = Date.UTC(2024, 0, 1)

const PREFIX_PATTERN = /^[a-z][a-z0-9]{2}$/
const ENTITY_ID_PATTERN = /^([a-z][a-z0-9]{2})_([0-9a-z]{12})$/

export type ClockPolicy = 'reuse-last' | 'throw'
export type SequenceOverflowPolicy = 'wait' | 'throw'

export interface SnowflakeOptions {
  /** 0..31; must be unique per process/datacenter pair. */
  datacenterId?: number
  /** 0..31; must be unique per process/datacenter pair. */
  workerId?: number
  /** Custom epoch in milliseconds. Defaults to 2024-01-01. */
  epoch?: number
  /** Clock rollback policy. `reuse-last` preserves monotonicity. */
  clockPolicy?: ClockPolicy
  /** Behavior when 2048 ids are generated in one millisecond. */
  sequenceOverflow?: SequenceOverflowPolicy
}

function encodeBase36(value: bigint, length = BASE36_ID_LENGTH): string {
  if (value < 0n) throw new Error('Cannot encode a negative Snowflake value')
  let output = ''
  let current = value
  for (let index = 0; index < length; index++) {
    output = ALPHABET[Number(current % BASE)]! + output
    current /= BASE
  }
  if (current !== 0n) throw new Error(`Snowflake value exceeds ${length} Base36 characters`)
  return output
}

function decodeBase36(value: string): bigint {
  let result = 0n
  for (const character of value) {
    const index = ALPHABET.indexOf(character)
    if (index < 0) throw new Error(`Invalid Base36 character: ${character}`)
    result = result * BASE + BigInt(index)
  }
  return result
}

function validateComponent(name: string, value: number, max: number): number {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new Error(`${name} must be an integer between 0 and ${max}`)
  }
  return value
}

/**
 * Snowflake generator with a 62-bit layout and fixed 12-character Base36 output.
 * One generator per process; all entities share it to preserve ordering.
 */
export class SnowflakeIdGenerator {
  readonly datacenterId: number
  readonly workerId: number
  readonly epoch: number
  private readonly clockPolicy: ClockPolicy
  private readonly sequenceOverflow: SequenceOverflowPolicy
  private lastTimestamp = -1
  private sequence = 0

  constructor(options: SnowflakeOptions = {}) {
    this.datacenterId = validateComponent('datacenterId', options.datacenterId ?? 0, 31)
    this.workerId = validateComponent('workerId', options.workerId ?? 0, 31)
    this.epoch = options.epoch ?? DEFAULT_SNOWFLAKE_EPOCH
    this.clockPolicy = options.clockPolicy ?? 'reuse-last'
    this.sequenceOverflow = options.sequenceOverflow ?? 'wait'
  }

  /**
   * Generate a 62-bit Snowflake encoded as exactly 12 lowercase Base36 chars.
   * `now` is a wall-clock millisecond timestamp used for deterministic tests.
   */
  create(prefix: string, now: number = Date.now()): string {
    assertIdPrefix(prefix)
    let timestamp = Math.floor(now) - this.epoch
    if (timestamp < 0) throw new Error('Snowflake clock is before the configured epoch')
    if (timestamp < this.lastTimestamp) {
      if (this.clockPolicy === 'throw') {
        throw new Error(`Snowflake clock moved backwards by ${this.lastTimestamp - timestamp}ms`)
      }
      timestamp = this.lastTimestamp
    }
    if (timestamp === this.lastTimestamp) {
      this.sequence++
      if (this.sequence > SNOWFLAKE_SEQUENCE_MAX) {
        if (this.sequenceOverflow === 'throw') {
          throw new Error('Snowflake sequence overflow in the current millisecond')
        }
        timestamp = this.waitNextMillis(timestamp)
        this.sequence = 0
      }
    } else {
      this.sequence = 0
    }
    this.lastTimestamp = timestamp
    const value =
      (BigInt(timestamp) << BigInt(SNOWFLAKE_DATACENTER_BITS + SNOWFLAKE_WORKER_BITS + SNOWFLAKE_SEQUENCE_BITS)) |
      (BigInt(this.datacenterId) << BigInt(SNOWFLAKE_WORKER_BITS + SNOWFLAKE_SEQUENCE_BITS)) |
      (BigInt(this.workerId) << BigInt(SNOWFLAKE_SEQUENCE_BITS)) |
      BigInt(this.sequence)
    const id = `${prefix}_${encodeBase36(value)}`
    if (id.length !== ENTITY_ID_VALUE_LENGTH) {
      throw new Error(`Entity id must be ${ENTITY_ID_VALUE_LENGTH} characters, got ${id.length}: ${id}`)
    }
    return id
  }

  private waitNextMillis(timestamp: number): number {
    let next = timestamp + 1
    while (Math.floor(Date.now()) - this.epoch < next) {
      // A single millisecond spin is bounded; production sequence overflow is rare.
    }
    next = Math.floor(Date.now()) - this.epoch
    return next > timestamp ? next : timestamp + 1
  }
}

let defaultGenerator: SnowflakeIdGenerator | undefined

function defaultSnowflake(): SnowflakeIdGenerator {
  if (defaultGenerator) return defaultGenerator
  const env = process.env
  const node = env.COMLINO_NODE_ID
    ? Number(env.COMLINO_NODE_ID)
    : Number.parseInt(randomBytes(2).toString('hex'), 16) & SNOWFLAKE_NODE_MAX
  const datacenterId = env.COMLINO_DATACENTER_ID
    ? Number(env.COMLINO_DATACENTER_ID)
    : (node >> SNOWFLAKE_WORKER_BITS) & 31
  const workerId = env.COMLINO_WORKER_ID
    ? Number(env.COMLINO_WORKER_ID)
    : node & 31
  defaultGenerator = new SnowflakeIdGenerator({ datacenterId, workerId })
  return defaultGenerator
}

export function assertIdPrefix(prefix: string): void {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new Error(
      `Invalid entity id prefix "${prefix}": expected exactly 3 lowercase alphanumeric characters`
    )
  }
}

/** Generate an id using the process-wide default Snowflake generator. */
export function createId(prefix: string, now: number = Date.now()): string {
  return defaultSnowflake().create(prefix, now)
}

/** Generate an id using the entity class's declared business prefix. */
export function createEntityId(entityClass: { idPrefix(): string; name?: string }): string {
  return createId(entityClass.idPrefix())
}

export interface ParsedEntityId {
  prefix: string
  /** 12-character Base36 Snowflake body. */
  body: string
  /** Absolute Unix millisecond timestamp (epoch + encoded time). */
  timestamp: number
  datacenterId: number
  workerId: number
  sequence: number
}

/** Validate and decode a prefixed Snowflake id. */
export function parseEntityId(id: string, epoch: number = DEFAULT_SNOWFLAKE_EPOCH): ParsedEntityId {
  const match = ENTITY_ID_PATTERN.exec(id)
  if (!match) throw new Error(`Invalid entity id: ${id}`)
  const [, prefix, body] = match
  const value = decodeBase36(body!)
  if (value >= 1n << BigInt(SNOWFLAKE_TOTAL_BITS)) throw new Error(`Snowflake value exceeds 62 bits: ${id}`)
  const sequence = Number(value & BigInt(SNOWFLAKE_SEQUENCE_MAX))
  const workerId = Number((value >> BigInt(SNOWFLAKE_SEQUENCE_BITS)) & 31n)
  const datacenterId = Number((value >> BigInt(SNOWFLAKE_WORKER_BITS + SNOWFLAKE_SEQUENCE_BITS)) & 31n)
  const timestamp = Number(value >> BigInt(SNOWFLAKE_DATACENTER_BITS + SNOWFLAKE_WORKER_BITS + SNOWFLAKE_SEQUENCE_BITS))
  return { prefix: prefix!, body: body!, timestamp: epoch + timestamp, datacenterId, workerId, sequence }
}

export function isEntityId(value: unknown): value is string {
  return typeof value === 'string' && ENTITY_ID_PATTERN.test(value)
}

/** Extract the absolute millisecond timestamp encoded in an entity id. */
export function entityIdTimestamp(id: string, epoch: number = DEFAULT_SNOWFLAKE_EPOCH): number {
  return parseEntityId(id, epoch).timestamp
}

/**
 * Startup validation: every concrete entity must explicitly own a valid
 * 3-character `idPrefix()`; inheriting the base implementation is rejected.
 */
export function assertEntityIdPrefixes(entities: ReadonlyArray<Function>): void {
  for (const entity of entities) {
    const name = entity.name || 'anonymous'
    if (!Object.hasOwn(entity, 'idPrefix')) {
      throw new Error(
        `Entity ${name} must override static idPrefix(): string`
      )
    }
    const prefix = (entity as unknown as { idPrefix(): string }).idPrefix()
    assertIdPrefix(prefix)
  }
}
