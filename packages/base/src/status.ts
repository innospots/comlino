/**
 * Status codes are stable, machine-readable identifiers in the form
 * `NAMESPACE.NAME`. HTTP status, business code and entity state are kept
 * independent: business code never changes when translations or HTTP mapping
 * are adjusted.
 */

export interface StatusCode {
  /** Stable business code, e.g. `COMMON.INVALID_ARGUMENT`. */
  readonly code: string
  /** HTTP status used by the JSON transport adapter. */
  readonly httpStatus: number
  /** i18n message key resolved by the presentation layer. */
  readonly messageKey: string
  /** Whether clients may retry the same logical operation. */
  readonly retryable?: boolean
}

/** 尚未附加命名空间和名称的状态定义。 */
export type StatusDefinition = Omit<StatusCode, 'code'>

/** Namespaces must be uppercase identifiers so public codes remain stable. */
export const STATUS_NAMESPACE_PATTERN = /^[A-Z][A-Z0-9_]*$/
export const STATUS_NAME_PATTERN = /^[A-Z][A-Z0-9_]*$/

/** 将状态定义映射为带完整代码的类型。 */
export type CodesOf<N extends string, M extends Record<string, StatusDefinition>> = {
  readonly [K in keyof M]: StatusCode & { readonly code: `${N}.${K & string}` }
}

/**
 * Declare a domain namespace. Domains own their namespace; the framework never
 * maintains a central mutable enum.
 *
 * @example
 * export const CustomerCodes = defineCodes('CRM', {
 *   NAME_EXISTS: { httpStatus: 409, messageKey: 'crm.customer.nameExists' },
 * })
 */
export function defineCodes<N extends string, M extends Record<string, StatusDefinition>>(
  namespace: N,
  definitions: M
): CodesOf<N, M> {
  if (!STATUS_NAMESPACE_PATTERN.test(namespace)) {
    throw new TypeError(`Invalid status code namespace: ${namespace}`)
  }
  const result = {} as Record<string, StatusCode>
  for (const [name, definition] of Object.entries(definitions)) {
    if (!STATUS_NAME_PATTERN.test(name)) {
      throw new TypeError(`Invalid status code name "${name}" in namespace ${namespace}`)
    }
    if (!Number.isInteger(definition.httpStatus) || definition.httpStatus < 100 || definition.httpStatus > 599) {
      throw new TypeError(`Invalid HTTP status for ${namespace}.${name}`)
    }
    if (!definition.messageKey) {
      throw new TypeError(`Missing messageKey for ${namespace}.${name}`)
    }
    Object.defineProperty(result, name, {
      value: Object.freeze({ ...definition, code: `${namespace}.${name}` }),
      enumerable: true,
      writable: false,
      configurable: false
    })
  }
  return Object.freeze(result) as CodesOf<N, M>
}

/** Framework-wide success code. */
export const OK: StatusCode = Object.freeze({
  code: 'OK',
  httpStatus: 200,
  messageKey: 'common.ok'
})

/** Common codes shared by every domain. */
export const CommonCodes = defineCodes('COMMON', {
  INVALID_ARGUMENT: { httpStatus: 400, messageKey: 'common.invalidArgument' },
  VALIDATION_FAILED: { httpStatus: 400, messageKey: 'common.validationFailed' },
  /** Body could not be parsed (malformed JSON, unsupported charset, …). */
  MALFORMED_BODY: { httpStatus: 400, messageKey: 'common.malformedBody' },
  /** Body exceeded the route or server limit. */
  PAYLOAD_TOO_LARGE: { httpStatus: 413, messageKey: 'common.payloadTooLarge' },
  /** Content-Type the server cannot decode. */
  UNSUPPORTED_MEDIA_TYPE: { httpStatus: 415, messageKey: 'common.unsupportedMediaType' }
})

export const AuthCodes = defineCodes('AUTH', {
  UNAUTHENTICATED: { httpStatus: 401, messageKey: 'auth.unauthenticated' },
  TOKEN_EXPIRED: { httpStatus: 401, messageKey: 'auth.tokenExpired', retryable: true },
  FORBIDDEN: { httpStatus: 403, messageKey: 'auth.forbidden' },
  PASSWORD_CHANGE_REQUIRED: { httpStatus: 403, messageKey: 'auth.passwordChangeRequired' }
})

export const ScopeCodes = defineCodes('SCOPE', {
  ACCESS_DENIED: { httpStatus: 403, messageKey: 'scope.accessDenied' },
  INVALID_SCOPE: { httpStatus: 400, messageKey: 'scope.invalidScope' }
})

export const ResourceCodes = defineCodes('RESOURCE', {
  NOT_FOUND: { httpStatus: 404, messageKey: 'resource.notFound' },
  CONFLICT: { httpStatus: 409, messageKey: 'resource.conflict' },
  VERSION_CONFLICT: { httpStatus: 409, messageKey: 'resource.versionConflict', retryable: true }
})

export const BusinessCodes = defineCodes('BUSINESS', {
  RULE_VIOLATION: { httpStatus: 422, messageKey: 'business.ruleViolation' }
})

export const ServiceCodes = defineCodes('SERVICE', {
  RATE_LIMITED: { httpStatus: 429, messageKey: 'service.rateLimited', retryable: true },
  UNAVAILABLE: { httpStatus: 503, messageKey: 'service.unavailable', retryable: true },
  UPSTREAM_TIMEOUT: { httpStatus: 504, messageKey: 'service.upstreamTimeout', retryable: true }
})

export const SystemCodes = defineCodes('SYSTEM', {
  INTERNAL_ERROR: { httpStatus: 500, messageKey: 'system.internalError' }
})

/** 框架内置状态码的联合类型。 */
export type AnyStatusDefinition = typeof CommonCodes[keyof typeof CommonCodes]
  | typeof AuthCodes[keyof typeof AuthCodes]
  | typeof ScopeCodes[keyof typeof ScopeCodes]
  | typeof ResourceCodes[keyof typeof ResourceCodes]
  | typeof BusinessCodes[keyof typeof BusinessCodes]
  | typeof ServiceCodes[keyof typeof ServiceCodes]
  | typeof SystemCodes[keyof typeof SystemCodes]

/**
 * Registry used at startup to detect duplicate codes and missing message keys.
 * Codes are frozen after the collection phase.
 */
export class StatusRegistry {
  private readonly codes = new Map<string, StatusCode>()
  private readonly messageKeys = new Set<string>()
  private frozen = false

  register(...definitions: ReadonlyArray<StatusCode | Record<string, StatusCode>>): void {
    this.assertNotFrozen()
    for (const definition of definitions) {
      if (definition && typeof definition === 'object' && 'code' in definition) {
        this.add(definition as StatusCode)
      } else {
        for (const value of Object.values(definition as Record<string, StatusCode>)) {
          this.add(value)
        }
      }
    }
  }

  private add(definition: StatusCode): void {
    if (!definition || typeof definition.code !== 'string') {
      throw new TypeError('Status code definition must have a string code')
    }
    const [namespace, name, ...rest] = definition.code.split('.')
    if (!namespace || !name || rest.length > 0 || !STATUS_NAMESPACE_PATTERN.test(namespace) || !STATUS_NAME_PATTERN.test(name)) {
      throw new TypeError(`Invalid status code: ${definition.code}`)
    }
    if (!Number.isInteger(definition.httpStatus) || definition.httpStatus < 100 || definition.httpStatus > 599) {
      throw new TypeError(`Invalid HTTP status for ${definition.code}`)
    }
    if (!definition.messageKey) throw new TypeError(`Missing messageKey for ${definition.code}`)
    const existing = this.codes.get(definition.code)
    if (existing) {
      throw new Error(`Duplicate status code: ${definition.code}`)
    }
    this.codes.set(definition.code, Object.freeze({ ...definition }))
    this.messageKeys.add(definition.messageKey)
  }

  find(code: string): StatusCode | undefined {
    return this.codes.get(code)
  }

  require(code: string): StatusCode {
    const found = this.codes.get(code)
    if (!found) throw new Error(`Unknown status code: ${code}`)
    return found
  }

  /** Return codes whose message keys have no translation for any locale. */
  missingMessages(keys: ReadonlySet<string>): string[] {
    return [...this.messageKeys].filter((key) => !keys.has(key)).sort()
  }

  list(): StatusCode[] {
    return [...this.codes.values()].sort((a, b) => a.code.localeCompare(b.code))
  }

  freeze(): void {
    this.frozen = true
  }

  get size(): number {
    return this.codes.size
  }

  private assertNotFrozen(): void {
    if (this.frozen) throw new Error('Status registry is frozen; declare codes during the collection phase')
  }
}
