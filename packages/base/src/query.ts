import { CommonCodes } from './status.js'
import { ValidationError, type ErrorDetail } from './exception.js'

/** 数据库查询使用的排序方向。 */
export type SortDirection = 'asc' | 'desc'

/** 单个排序字段及方向。 */
export interface SortSpec {
  field: string
  direction: SortDirection
}

/** 经过规范化的分页与排序参数。 */
export interface PageQuery {
  page: number
  pageSize: number
  sort?: ReadonlyArray<SortSpec>
}

/** 从请求接收的原始分页参数。 */
export interface PageQueryInput {
  page?: unknown
  pageSize?: unknown
  sort?: unknown
}

/** 分页上限、默认值与允许排序字段。 */
export interface PageQueryOptions {
  /** Whitelisted sortable fields. Sorting by any other field is rejected. */
  allowedSorts: ReadonlyArray<string>
  defaultPageSize?: number
  maxPageSize?: number
  /** Default stable ordering; id is appended as a tie-breaker when missing. */
  defaultSort?: ReadonlyArray<SortSpec>
  allowNoSort?: boolean
}

/** 未指定每页数量时的默认值。 */
export const DEFAULT_PAGE_SIZE = 20
/** 框架默认的单页数量上限。 */
export const MAX_PAGE_SIZE = 200

function invalid(field: string, code: string, message: string): ValidationError {
  return new ValidationError([{ field, code, message }], CommonCodes.INVALID_ARGUMENT)
}

function parseInteger(value: unknown, field: string, fallback: number): number {
  if (value === undefined || value === null || value === '') return fallback
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN
  if (!Number.isInteger(parsed)) throw invalid(field, 'INVALID_INTEGER', `${field} must be an integer`)
  return parsed
}

function parseSort(value: unknown, allowed: ReadonlySet<string>): SortSpec[] {
  if (value === undefined || value === null || value === '') return []
  const raw: SortSpec[] = []
  const push = (field: string, direction: unknown) => {
    const dir = direction === undefined || direction === '' ? 'asc' : direction
    if (dir !== 'asc' && dir !== 'desc') {
      throw invalid('sort', 'INVALID_DIRECTION', `Sort direction for ${field} must be asc or desc`)
    }
    raw.push({ field, direction: dir })
  }

  if (typeof value === 'string') {
    for (const part of value.split(',')) {
      const trimmed = part.trim()
      if (!trimmed) continue
      const [field, direction] = trimmed.split(':')
      if (!field) throw invalid('sort', 'INVALID_SORT', 'Sort expression is empty')
      push(field, direction)
    }
  } else if (Array.isArray(value)) {
    for (const entry of value) {
      if (typeof entry === 'string') {
        const [field, direction] = entry.split(':')
        if (!field) throw invalid('sort', 'INVALID_SORT', 'Sort expression is empty')
        push(field, direction)
      } else if (entry && typeof entry === 'object') {
        const record = entry as Record<string, unknown>
        const field = record.field
        if (typeof field !== 'string' || !field) {
          throw invalid('sort', 'INVALID_SORT', 'Sort field is required')
        }
        push(field, record.direction)
      } else {
        throw invalid('sort', 'INVALID_SORT', 'Sort entry must be a string or object')
      }
    }
  } else {
    throw invalid('sort', 'INVALID_SORT', 'Sort must be a string or array')
  }

  for (const entry of raw) {
    if (!allowed.has(entry.field)) {
      throw invalid('sort', 'SORT_NOT_ALLOWED', `Sorting by "${entry.field}" is not allowed`)
    }
  }
  return raw
}

/**
 * Validate and normalise a page query. Pagination starts at 1. A stable id
 * tie-breaker is appended so database page boundaries are deterministic.
 */
export function normalizePageQuery(input: PageQueryInput = {}, options: PageQueryOptions): PageQuery {
  const defaultPageSize = options.defaultPageSize ?? DEFAULT_PAGE_SIZE
  const maxPageSize = options.maxPageSize ?? MAX_PAGE_SIZE
  const page = parseInteger(input.page, 'page', 1)
  if (page < 1) throw invalid('page', 'PAGE_OUT_OF_RANGE', 'page must be >= 1')
  const pageSize = parseInteger(input.pageSize, 'pageSize', defaultPageSize)
  if (pageSize < 1 || pageSize > maxPageSize) {
    throw invalid('pageSize', 'PAGE_SIZE_OUT_OF_RANGE', `pageSize must be between 1 and ${maxPageSize}`)
  }
  const allowed = new Set(options.allowedSorts)
  const sort = [...parseSort(input.sort, allowed)]
  if (sort.length === 0) {
    const defaults = options.defaultSort ?? [{ field: 'id', direction: 'asc' }]
    if (options.defaultSort) {
      for (const entry of defaults) {
        if (!allowed.has(entry.field)) {
          throw invalid('sort', 'SORT_NOT_ALLOWED', `Default sort field "${entry.field}" is not allowed`)
        }
        if (entry.direction !== 'asc' && entry.direction !== 'desc') {
          throw invalid('sort', 'INVALID_DIRECTION', `Default sort direction for ${entry.field} must be asc or desc`)
        }
      }
    }
    sort.push(...defaults)
  }
  if (!sort.some((entry) => entry.field === 'id') && allowed.has('id')) {
    sort.push({ field: 'id', direction: 'asc' })
  }
  return { page, pageSize, sort: Object.freeze(sort.map((entry) => Object.freeze(entry))) }
}

/** Convert a page query to a database offset/limit pair. */
export function pageToOffset(query: PageQuery): { offset: number; limit: number } {
  return { offset: (query.page - 1) * query.pageSize, limit: query.pageSize }
}

/** Parse an `IdRequest` path/body value and reject empty identifiers. */
export function parseId(value: unknown, field = 'id'): string {
  if (typeof value !== 'string' || value.trim() === '') {
    const detail: ErrorDetail = { field, code: 'INVALID_ID', message: `${field} must be a non-empty string` }
    throw new ValidationError([detail], CommonCodes.INVALID_ARGUMENT)
  }
  return value
}
