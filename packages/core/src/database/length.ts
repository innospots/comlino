/**
 * Database field-length standards.
 *
 * All string columns use a power of two (8/16/32/64/128/256/512/1024/...).
 * Powers of two keep MySQL utf8mb4 index byte limits predictable, make schema
 * diffs obvious, and avoid arbitrary lengths such as 36/190/191/254.
 */
export const FIELD_LENGTH = {
  /** Primary-key and foreign-key columns (22-character generated ids). */
  id: 32,
  /** Small flags/codes, e.g. status, type, locale. */
  flag: 8,
  /** Very short codes / IP addresses. */
  tiny: 16,
  /** Short enum/type values. */
  short: 32,
  /** UUID-like identifiers and short names. */
  small: 64,
  /** Standard names, keys and audit ids. */
  medium: 128,
  /** Long names, resource keys and URLs. */
  large: 256,
  /** Object keys, hashes and descriptions. */
  xlarge: 512,
  /** Reserved for large text-like values. */
  xxlarge: 1024
} as const

export type FieldLength = (typeof FIELD_LENGTH)[keyof typeof FIELD_LENGTH]

export function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0
}

export interface LengthMetadata {
  tableName?: string
  props?: ReadonlyArray<{ name?: string; length?: number }>
}

/**
 * Fail startup when an entity declares a non-power-of-two string length.
 * This catches new business entities before migrations are generated.
 */
export function assertPowerOfTwoLengths(metadata: ReadonlyArray<LengthMetadata>): void {
  for (const table of metadata) {
    for (const property of table.props ?? []) {
      const length = property.length
      if (length === undefined) continue
      if (!isPowerOfTwo(length)) {
        throw new Error(
          `Invalid column length ${length} for ${table.tableName ?? 'unknown'}.${property.name ?? 'unknown'}: ` +
            'database string lengths must be powers of two'
        )
      }
    }
  }
}
