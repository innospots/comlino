import type { PactorHttpHooks } from '@pactor-app/app'
import { TENANT_HEADER, activeTenant, activeWorkspace, WORKSPACE_HEADER } from './context.js'

interface ComlinoEnvelope {
  success?: unknown
  code?: unknown
  data?: unknown
  message?: unknown
}

function isComlinoEnvelope(value: unknown): value is ComlinoEnvelope & { success: boolean } {
  return typeof value === 'object' && value !== null && typeof (value as ComlinoEnvelope).success === 'boolean'
}

export function createComlinoHttpAdapter(): PactorHttpHooks {
  return {
    request(config) {
      const headers: Record<string, string> = { ...(config.headers as Record<string, string>) }
      const tenant = activeTenant()
      const workspace = activeWorkspace()
      if (tenant !== undefined) headers[TENANT_HEADER] = tenant
      if (workspace !== undefined) headers[WORKSPACE_HEADER] = workspace
      return { ...config, headers }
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
