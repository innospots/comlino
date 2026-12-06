import { Context } from 'cordis'
import { describe, expect, it } from 'vitest'
import { I18nService } from '@comlino/core/i18n'
import { LoggingService, MANDATORY_REDACT_PATHS, sanitizeForLog, withLogContext } from '@comlino/core/logging'
import { CommonCodes } from '@comlino/base'

function i18n() {
  const ctx = new Context()
  return { ctx, service: new I18nService(ctx, { defaultLocale: 'zh-CN', supportedLocales: ['zh-CN', 'en-US'] }) }
}

describe('i18n service', () => {
  it('translates with fallback and records missing keys', () => {
    const { service } = i18n()
    service.addMessages('zh-CN', { 'crm.title': '客户', 'crm.count': '共 {{count}} 条' }, 'test')
    service.addMessages('en-US', { 'crm.title': 'Customers' }, 'test')
    expect(service.translate('crm.title')).toBe('客户')
    expect(service.translate('crm.count', { count: 3 })).toBe('共 3 条')
    expect(service.translate('crm.title', {}, 'en-US')).toBe('Customers')
    expect(service.translate('crm.title', {}, 'fr-FR')).toBe('客户')
    expect(service.translate('missing.key')).toBe('missing.key')
    expect(service.missingKeys()).toContain('missing.key')
  })

  it('rejects duplicate keys unless explicitly allowed', () => {
    const { service } = i18n()
    service.addMessages('zh-CN', { a: '1' })
    expect(() => service.addMessages('zh-CN', { a: '2' })).toThrow(/Duplicate/)
  })

  it('resolves Accept-Language and checks status messages', () => {
    const { service } = i18n()
    service.addMessages('zh-CN', { 'common.invalidArgument': '参数错误' })
    expect(service.resolveLocale({ acceptLanguage: 'en-US;q=0.9, zh-CN;q=1' }).locale).toBe('zh-CN')
    expect(service.resolveLocale({ acceptLanguage: 'zh-CN' }).timezone).toBe('UTC')
    expect(service.checkStatusMessages([CommonCodes.INVALID_ARGUMENT])).toEqual([])
    expect(service.checkStatusMessages([CommonCodes.VALIDATION_FAILED])).toEqual(['common.validationFailed'])
  })

  it('uses the configured application timezone by default', () => {
    const ctx = new Context()
    const service = new I18nService(ctx, {
      defaultLocale: 'zh-CN',
      supportedLocales: ['zh-CN'],
      timezone: 'Asia/Shanghai'
    })
    expect(service.resolveLocale({}).timezone).toBe('Asia/Shanghai')
    expect(service.translate('common.ok')).toBe('common.ok')
  })
})

describe('logging', () => {
  it('redacts secrets recursively and never reveals secret fragments', () => {
    const sanitized = sanitizeForLog({
      password: 'super-secret',
      nested: { token: 'abc', value: 1 },
      list: [{ apiKey: 'k' }]
    }) as Record<string, unknown>
    expect(sanitized.password).toBe('[REDACTED]')
    expect((sanitized.nested as Record<string, unknown>).token).toBe('[REDACTED]')
    expect(JSON.stringify(sanitized)).not.toContain('super-secret')
    expect(MANDATORY_REDACT_PATHS).toContain('password')
  })

  it('attaches request context and component name to log lines', async () => {
    const ctx = new Context()
    const service = new LoggingService(ctx, {
      memory: true,
      level: 'info',
      applicationId: 'app-1',
      realm: 'portal'
    })
    const logger = service.get('crm.customer')
    withLogContext({ requestId: 'req-1', tenantId: 't1' }, () => {
      logger.info({ password: 'secret', action: 'create' }, 'customer created')
    })
    await service.raw.flush()
    const lines = service.getMemoryLines()
    expect(lines.length).toBe(1)
    const parsed = JSON.parse(lines[0]!)
    expect(parsed.component).toBe('crm.customer')
    expect(parsed.requestId).toBe('req-1')
    expect(parsed.password).toBe('[REDACTED]')
    expect(parsed.applicationId).toBe('app-1')
    expect(JSON.stringify(parsed)).not.toContain('secret')
  })
})
