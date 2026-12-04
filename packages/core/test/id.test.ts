import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SNOWFLAKE_EPOCH,
  ENTITY_ID_VALUE_LENGTH,
  SNOWFLAKE_NODE_MAX,
  SnowflakeIdGenerator,
  assertEntityIdPrefixes,
  createEntityId,
  entityIdTimestamp,
  isEntityId,
  parseEntityId
} from '@comlino/core/id'
import { BaseEntity } from '@comlino/core/entity'

const NOW = DEFAULT_SNOWFLAKE_EPOCH + 1_700_000_000_000

function generator(options: ConstructorParameters<typeof SnowflakeIdGenerator>[0] = {}) {
  return new SnowflakeIdGenerator({ datacenterId: 1, workerId: 1, ...options })
}

describe('62-bit Snowflake + Base36 entity ids', () => {
  it('creates a 3-character prefix plus fixed 16-character value', () => {
    const id = generator().create('usr', NOW)
    expect(id).toMatch(/^usr_[0-9a-z]{12}$/)
    expect(id).toHaveLength(ENTITY_ID_VALUE_LENGTH)
    expect(id).toHaveLength(16)
    expect(isEntityId(id)).toBe(true)
    expect(parseEntityId(id)).toMatchObject({
      prefix: 'usr',
      timestamp: NOW,
      datacenterId: 1,
      workerId: 1,
      sequence: 0
    })
    expect(entityIdTimestamp(id)).toBe(NOW)
  })

  it('is lexicographically time-ordered and sequence-monotonic in one millisecond', () => {
    const snowflake = generator()
    const first = snowflake.create('usr', NOW)
    const second = snowflake.create('usr', NOW)
    const third = snowflake.create('usr', NOW + 1)
    expect(second > first).toBe(true)
    expect(third > second).toBe(true)
    expect(parseEntityId(second).sequence).toBe(1)
  })

  it('does not move backwards when the clock regresses', () => {
    const snowflake = generator({ clockPolicy: 'reuse-last' })
    const first = snowflake.create('usr', NOW + 100)
    const second = snowflake.create('usr', NOW)
    expect(entityIdTimestamp(second)).toBeGreaterThanOrEqual(entityIdTimestamp(first))
    expect(second > first).toBe(true)
  })

  it('can fail closed on clock rollback', () => {
    const snowflake = generator({ clockPolicy: 'throw' })
    snowflake.create('usr', NOW + 100)
    expect(() => snowflake.create('usr', NOW)).toThrow(/clock moved backwards/)
  })

  it('fits the VARCHAR(32) primary/reference column', () => {
    const id = generator().create('usr', NOW)
    expect(id.length).toBeLessThanOrEqual(32)
  })

  it('requires exactly 3 prefix characters and valid Snowflake components', () => {
    expect(() => generator().create('us', NOW)).toThrow(/exactly 3/)
    expect(() => generator().create('usxx', NOW)).toThrow(/exactly 3/)
    expect(() => generator().create('UPPER', NOW)).toThrow(/exactly 3/)
    expect(() => new SnowflakeIdGenerator({ workerId: 32 })).toThrow(/workerId/)
    expect(() => new SnowflakeIdGenerator({ datacenterId: -1 })).toThrow(/datacenterId/)
    expect(() => parseEntityId('usr_not-a-valid-id')).toThrow(/Invalid entity id/)
    expect(isEntityId('random-uuid')).toBe(false)
    expect(SNOWFLAKE_NODE_MAX).toBe(1023)
  })

  it('requires concrete entities to declare their own prefix', () => {
    class MissingPrefix extends BaseEntity {}
    class GoodEntity extends BaseEntity {
      static override idPrefix(): string {
        return 'cus'
      }
    }
    expect(() => assertEntityIdPrefixes([MissingPrefix])).toThrow(/override static idPrefix/)
    expect(() => assertEntityIdPrefixes([GoodEntity])).not.toThrow()
    expect(createEntityId(GoodEntity)).toMatch(/^cus_[0-9a-z]{12}$/)
  })
})
