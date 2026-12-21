/**
 * Framework baseline translations and the complete framework status-code list.
 *
 * Extensions must contribute their own message keys; the I18n component checks
 * that every contributed status code has a default-locale message.
 */
import { CommonCodes, AuthCodes, ScopeCodes, ResourceCodes, BusinessCodes, ServiceCodes, SystemCodes, type StatusCode } from '@comlino/base'

/** Framework baseline messages. Extensions must provide their own keys. */
export const defaultMessages: Record<string, Record<string, string>> = {
  'zh-CN': {
    'common.ok': '成功',
    'common.invalidArgument': '参数错误',
    'common.validationFailed': '校验失败',
    'common.malformedBody': '请求体格式错误',
    'common.payloadTooLarge': '请求体超过大小限制',
    'common.unsupportedMediaType': '不支持的 Content-Type',
    'auth.unauthenticated': '请先登录',
    'auth.tokenExpired': '登录已过期',
    'auth.forbidden': '无权执行该操作',
    'auth.passwordChangeRequired': '请先修改密码后再继续操作',
    'scope.invalidScope': '无效的访问范围',
    'scope.accessDenied': '当前范围无权访问',
    'resource.notFound': '资源不存在',
    'resource.conflict': '资源冲突',
    'resource.versionConflict': '资源已被修改，请刷新后重试',
    'business.ruleViolation': '业务规则校验失败',
    'service.rateLimited': '请求过于频繁，请稍后重试',
    'service.unavailable': '服务暂不可用',
    'service.upstreamTimeout': '上游服务超时',
    'system.internalError': '系统内部错误'
  },
  'en-US': {
    'common.ok': 'OK',
    'common.invalidArgument': 'Invalid argument',
    'common.validationFailed': 'Validation failed',
    'common.malformedBody': 'Malformed request body',
    'common.payloadTooLarge': 'Request body too large',
    'common.unsupportedMediaType': 'Unsupported content type',
    'auth.unauthenticated': 'Authentication required',
    'auth.tokenExpired': 'Session expired',
    'auth.forbidden': 'Forbidden',
    'auth.passwordChangeRequired': 'Change your password before continuing',
    'scope.invalidScope': 'Invalid scope',
    'scope.accessDenied': 'Access denied in the current scope',
    'resource.notFound': 'Resource not found',
    'resource.conflict': 'Resource conflict',
    'resource.versionConflict': 'Resource was modified; refresh and retry',
    'business.ruleViolation': 'Business rule violation',
    'service.rateLimited': 'Too many requests; retry later',
    'service.unavailable': 'Service unavailable',
    'service.upstreamTimeout': 'Upstream timeout',
    'system.internalError': 'Internal server error'
  }
}

/** Return every framework status code for message completeness checks. */
export function allFrameworkStatuses(): StatusCode[] {
  return [
    ...Object.values(CommonCodes),
    ...Object.values(AuthCodes),
    ...Object.values(ScopeCodes),
    ...Object.values(ResourceCodes),
    ...Object.values(BusinessCodes),
    ...Object.values(ServiceCodes),
    ...Object.values(SystemCodes)
  ]
}
