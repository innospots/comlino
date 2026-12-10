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
  type Result,
  type StatusCode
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
 * Map a transport-level parse failure to its own stable code.
 *
 * Fastify raises `FastifyError` for a body it could not read. Those are *client*
 * mistakes and must not be reported as `SYSTEM.INTERNAL_ERROR`: a 500 tells the
 * caller to retry and tells operators to look at the server, when the actual
 * answer is "send valid JSON" or "the payload is too large". Kept as a small
 * mapping rather than a Fastify dependency so the adapter stays transport-neutral.
 */
const TRANSPORT_CODES: Record<string, StatusCode> = {
  FST_ERR_CTP_INVALID_JSON_BODY: CommonCodes.MALFORMED_BODY,
  FST_ERR_CTP_EMPTY_JSON_BODY: CommonCodes.MALFORMED_BODY,
  FST_ERR_CTP_INVALID_MEDIA_TYPE: CommonCodes.UNSUPPORTED_MEDIA_TYPE,
  FST_ERR_CTP_INVALID_CONTENT_LENGTH: CommonCodes.MALFORMED_BODY,
  FST_ERR_CTP_BODY_TOO_LARGE: CommonCodes.PAYLOAD_TOO_LARGE
}

function transportStatus(error: unknown): StatusCode | undefined {
  const code = (error as { code?: unknown } | undefined)?.code
  return typeof code === 'string' ? TRANSPORT_CODES[code] : undefined
}

/**
 * Convert any thrown value into a safe HTTP result. Unknown errors never leak
 * SQL, configuration or secrets; only stable code/messageKey and requestId.
 */
export function toHttpError(error: unknown, requestId: string, i18n?: I18nService, locale?: string): HttpErrorResult {
  // A body the server could not parse is a client mistake, not a server fault:
  // answering 500 would both mislead the caller and hide a real bug in logs.
  const transport = transportStatus(error)
  const normalized = transport ? undefined : normalizeError(error)
  const status = transport ?? normalized!.status
  const details = normalized?.details
  const message = i18n
    ? i18n.translateStatus(status, locale, normalized?.args)
    : status.messageKey
  const body = failure(status, message, requestId, details)
  return {
    status: status.httpStatus,
    body,
    log: {
      code: status.code,
      message,
      expected: normalized?.expected ?? true,
      details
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
