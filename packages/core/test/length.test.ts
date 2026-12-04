import { describe, expect, it } from 'vitest'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { createOrm } from '@comlino/core/database'
import { assertPowerOfTwoLengths, isPowerOfTwo } from '@comlino/core/database'
import { BaseEntity } from '@comlino/core/entity'

@Entity({ tableName: 'test_bad_length' })
class BadLengthEntity extends BaseEntity {
  @PrimaryKey({ type: 'string', length: 32 })
  badLengthId: string = 'cus_000000000001'

  static override idPrefix(): string {
    return 'cus'
  }

  @Property({ type: 'string', length: 100 })
  name!: string
}

describe('power-of-two column lengths', () => {
  it('accepts powers of two and rejects arbitrary lengths', () => {
    expect(isPowerOfTwo(64)).toBe(true)
    expect(isPowerOfTwo(512)).toBe(true)
    expect(isPowerOfTwo(36)).toBe(false)
    expect(() =>
      assertPowerOfTwoLengths([{ tableName: 'x', props: [{ name: 'name', length: 36 }] }])
    ).toThrow(/powers of two/)
  })

  it('fails ORM startup for an entity with a non-power-of-two column', async () => {
    await expect(
      createOrm({
        database: {
          driver: 'sqlite',
          connection: { filename: ':memory:' },
          options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
        },
        entities: [BadLengthEntity],
        memory: true
      })
    ).rejects.toThrow(/powers of two/)
  })
})
