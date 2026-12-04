import {
  AuthCodes,
  BusinessCodes,
  CommonCodes,
  ResourceCodes,
  ScopeCodes,
  ServiceCodes,
  SystemCodes,
  type StatusCode
} from './status.js'

export interface ErrorDetail {
  readonly field: string
  readonly code: string
  readonly message: string
}

/**
 * Base framework error. Only a small set of semantic subclasses exists; adding
 * one class per status code would make error handling unmaintainable.
 */
export class ComlinoError extends Error {
  readonly status: StatusCode
  readonly args: Readonly<Record<string, unknown>>
  readonly details: ReadonlyArray<ErrorDetail> | undefined
  /** `true` for errors that are safe to expose to clients. */
  readonly expected: boolean

  constructor(
    status: StatusCode,
    args: Readonly<Record<string, unknown>> = {},
    options: ErrorOptions & {
      details?: ReadonlyArray<ErrorDetail>
      expected?: boolean
    } = {}
  ) {
    super(status.code, options)
    this.name = 'ComlinoError'
    this.status = status
    this.args = Object.freeze({ ...args })
    this.details = options.details
    this.expected = options.expected ?? true
  }

  /** Safe, non-sensitive payload used by logs and transports. */
  toPayload(): {
    code: string
    httpStatus: number
    messageKey: string
    args: Readonly<Record<string, unknown>>
    details?: ReadonlyArray<ErrorDetail>
  } {
    return {
      code: this.status.code,
      httpStatus: this.status.httpStatus,
      messageKey: this.status.messageKey,
      args: this.args,
      ...(this.details ? { details: this.details } : {})
    }
  }

  override toString(): string {
    return `${this.status.code}: ${this.status.messageKey}`
  }
}

export class BusinessError extends ComlinoError {
  constructor(status: StatusCode, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'BusinessError'
  }
}

export class ValidationError extends ComlinoError {
  constructor(
    details: ReadonlyArray<ErrorDetail>,
    status: StatusCode = CommonCodes.VALIDATION_FAILED,
    args: Readonly<Record<string, unknown>> = {}
  ) {
    super(status, args, { details })
    this.name = 'ValidationError'
    // Human-readable summary; the machine code stays on `status.code`.
    this.message = details.map((detail) => `${detail.field}: ${detail.message}`).join('; ') || status.code
  }
}

export class AuthenticationError extends ComlinoError {
  constructor(status: StatusCode = AuthCodes.UNAUTHENTICATED, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'AuthenticationError'
  }
}

export class AuthorizationError extends ComlinoError {
  constructor(status: StatusCode = AuthCodes.FORBIDDEN, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'AuthorizationError'
  }
}

export class ScopeError extends ComlinoError {
  constructor(status: StatusCode = ScopeCodes.ACCESS_DENIED, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'ScopeError'
    if (typeof args.reason === 'string') this.message = `${status.code}: ${args.reason}`
  }
}

export class NotFoundError extends ComlinoError {
  constructor(status: StatusCode = ResourceCodes.NOT_FOUND, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'NotFoundError'
  }
}

export class ConflictError extends ComlinoError {
  constructor(status: StatusCode = ResourceCodes.CONFLICT, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, options)
    this.name = 'ConflictError'
    if (typeof args.reason === 'string') this.message = `${status.code}: ${args.reason}`
    else if (typeof args.field === 'string') this.message = `${status.code}: ${args.field}`
  }
}

export class InfrastructureError extends ComlinoError {
  constructor(status: StatusCode = SystemCodes.INTERNAL_ERROR, args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(status, args, { ...options, expected: false })
    this.name = 'InfrastructureError'
  }
}

export class RateLimitError extends ComlinoError {
  constructor(args: Readonly<Record<string, unknown>> = {}) {
    super(ServiceCodes.RATE_LIMITED, args)
    this.name = 'RateLimitError'
  }
}

export class UpstreamTimeoutError extends ComlinoError {
  constructor(args: Readonly<Record<string, unknown>> = {}, options?: ErrorOptions) {
    super(ServiceCodes.UPSTREAM_TIMEOUT, args, options)
    this.name = 'UpstreamTimeoutError'
  }
}

/**
 * Normalise arbitrary thrown values. Unknown errors become a generic internal
 * error so SQL, configuration and secret material never reach clients.
 */
export function normalizeError(error: unknown): ComlinoError {
  if (error instanceof ComlinoError) return error
  if (error instanceof Error) {
    return new InfrastructureError(SystemCodes.INTERNAL_ERROR, {}, { cause: error })
  }
  return new InfrastructureError(SystemCodes.INTERNAL_ERROR, { valueType: typeof error })
}

/** True when the value is a framework error that is safe to expose. */
export function isExpectedError(error: unknown): error is ComlinoError {
  return error instanceof ComlinoError && error.expected
}
