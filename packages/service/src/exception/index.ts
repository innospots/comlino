/**
 * Unified exception mapping to safe HTTP Result envelopes.
 *
 * Known ComlinoError values keep their stable code/HTTP status; unknown errors become
 * a generic SYSTEM.INTERNAL_ERROR and never leak SQL, config or secret material.
 */
import {
  ComlinoError,
  CommonCodes,
  ResourceCodes,
  SystemCodes,
  failure,
  normalizeError,
  type ErrorDetail,
  type Result
} from '@comlino/base'
import type { I18nService } from '@comlino/core/i18n'

/** HTTP status, safe Result body and log fields for an error. */
export interface HttpErrorResult {
  status: number
  body: Result<never>
  log: {
    code: string
    message: string
    expected: boolean
    details?: ReadonlyArray<ErrorDetail>
  }
}

/**
 * Convert any thrown value into a safe HTTP result. Unknown errors never leak
 * SQL, configuration or secrets; only stable code/messageKey and requestId.
 */
export function toHttpError(error: unknown, requestId: string, i18n?: I18nService, locale?: string): HttpErrorResult {
  const normalized = normalizeError(error)
  const status = normalized.status
  const message = i18n
    ? i18n.translateStatus(status, locale, normalized.args)
    : status.messageKey
  const body = failure(status, message, requestId, normalized.details)
  return {
    status: status.httpStatus,
    body,
    log: {
      code: status.code,
      message,
      expected: normalized.expected,
      details: normalized.details
    }
  }
}

/** Map a validation error into stable field details (already safe). */
export function validationFailure(details: ReadonlyArray<ErrorDetail>, requestId: string, i18n?: I18nService, locale?: string): Result<never> {
  const status = CommonCodes.VALIDATION_FAILED
  const message = i18n ? i18n.translateStatus(status, locale) : status.messageKey
  return failure(status, message, requestId, details)
}

/** Build a safe 404 Result envelope. */
export function notFound(requestId: string, i18n?: I18nService, locale?: string): HttpErrorResult {
  const status = ResourceCodes.NOT_FOUND
  const message = i18n ? i18n.translateStatus(status, locale) : status.messageKey
  return {
    status: status.httpStatus,
    body: failure(status, message, requestId),
    log: { code: status.code, message, expected: true }
  }
}

/** Build a safe 500 Result envelope. */
export function internalError(requestId: string, i18n?: I18nService, locale?: string): HttpErrorResult {
  const status = SystemCodes.INTERNAL_ERROR
  const message = i18n ? i18n.translateStatus(status, locale) : status.messageKey
  return {
    status: status.httpStatus,
    body: failure(status, message, requestId),
    log: { code: status.code, message, expected: false }
  }
}

/** Type guard for framework errors. */
export function isComlinoError(error: unknown): error is ComlinoError {
  return error instanceof ComlinoError
}
