import type { ErrorDetail } from './exception.js'
import { OK, type StatusCode } from './status.js'

/** 分页结果；total 表示过滤后的总记录数。 */
export interface PageResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

/** 统一响应结构，success 区分成功数据和错误详情。 */
export type Result<T> =
  | {
      success: true
      code: 'OK'
      data: T
      requestId: string
    }
  | {
      success: false
      code: string
      message: string
      requestId: string
      details?: ReadonlyArray<ErrorDetail>
    }

/** Build a successful JSON transport envelope. */
export function success<T>(data: T, requestId: string): Result<T> {
  return { success: true, code: 'OK', data, requestId }
}

/** Build a failed JSON transport envelope. */
export function failure(
  status: StatusCode,
  message: string,
  requestId: string,
  details?: ReadonlyArray<ErrorDetail>
): Result<never> {
  return {
    success: false,
    code: status.code,
    message,
    requestId,
    ...(details && details.length > 0 ? { details } : {})
  }
}

/** Build a page result while enforcing the shared pagination shape. */
export function pageResult<T>(items: T[], total: number, page: number, pageSize: number): PageResult<T> {
  if (!Number.isInteger(total) || total < 0) throw new TypeError('total must be a non-negative integer')
  return { items, total, page, pageSize }
}

/** 收窄结果类型到成功分支。 */
export function isSuccess<T>(result: Result<T>): result is Extract<Result<T>, { success: true }> {
  return result.success
}

/** 收窄结果类型到失败分支。 */
export function isFailure<T>(result: Result<T>): result is Extract<Result<T>, { success: false }> {
  return !result.success
}

export { OK }
