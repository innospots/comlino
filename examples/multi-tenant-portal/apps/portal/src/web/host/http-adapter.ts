import type { PactorHttpHooks } from '@pactor-app/app'
import { withCsrfHeader } from '@comlino/ui-modules'

interface ComlinoEnvelope {
  success?: unknown
  code?: unknown
  data?: unknown
  message?: unknown
}

function isComlinoEnvelope(value: unknown): value is ComlinoEnvelope & { success: boolean } {
  return typeof value === 'object' && value !== null && typeof (value as ComlinoEnvelope).success === 'boolean'
}

/** Comlino envelope + CSRF adapter for the Pactor runtime. */
export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request(config) {
      return withCsrfHeader({ ...config, headers: { ...(config.headers ?? {}) } })
    },
    response(data) {
      if (!isComlinoEnvelope(data)) return data
      if (data.success) return data.data
      const message = typeof data.message === 'string' && data.message.trim() ? data.message : '请求失败'
      const code = typeof data.code === 'string' ? data.code : 'UNKNOWN'
      throw new Error(`${message} (${code})`)
    }
  }
}
