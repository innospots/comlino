/**
 * Comlino HTTP adapter for the admin Pactor runtime.
 *
 * Admin requests carry no tenant header: the admin realm authorizes at system
 * scope. Only the Result envelope differs from Pactor's default contract.
 */
import type { PactorHttpHooks } from '@pactor-app/app'

interface ComlinoEnvelope {
  success?: unknown
  code?: unknown
  data?: unknown
  message?: unknown
}

function isComlinoEnvelope(value: unknown): value is ComlinoEnvelope & { success: boolean } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ComlinoEnvelope).success === 'boolean'
  )
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    response(data) {
      if (!isComlinoEnvelope(data)) return data
      if (data.success) return data.data
      const message =
        typeof data.message === 'string' && data.message.trim() ? data.message : '请求失败'
      const code = typeof data.code === 'string' ? data.code : 'UNKNOWN'
      throw new Error(`${message} (${code})`)
    }
  }
}
