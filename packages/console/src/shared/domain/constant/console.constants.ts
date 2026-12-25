/**
 * Console-owned contribution contracts.
 *
 * Stable status codes, resources, settings, dictionaries, navigation and messages
 * shared by Admin and Portal. These declarations are frozen before application
 * startup and consumed by the contribution registry.
 */
import { defineCodes } from '@comlino/base'

/** Console-owned status codes; public codes never change after release. */
export const ConsoleCodes = defineCodes('CONSOLE', {
  ROLE_IN_USE: { httpStatus: 409, messageKey: 'console.roleInUse' },
  LAST_OWNER: { httpStatus: 409, messageKey: 'console.lastOwner' },
  INVALID_INVITATION: { httpStatus: 400, messageKey: 'console.invalidInvitation' },
  TENANT_DISABLED: { httpStatus: 403, messageKey: 'console.tenantDisabled' },
  PASSWORD_UNCHANGED: { httpStatus: 422, messageKey: 'console.passwordUnchanged' },
  OTP_REQUIRED: { httpStatus: 400, messageKey: 'console.otpRequired' },
  OTP_INVALID: { httpStatus: 400, messageKey: 'console.otpInvalid' }
})


/** Console-owned status/navigation message catalogs. */
export const CONSOLE_MESSAGES: Record<string, Record<string, string>> = {
  'zh-CN': {
    'console.roleInUse': '角色仍被使用，无法删除',
    'console.lastOwner': '不能移除最后一位所有者',
    'console.invalidInvitation': '邀请无效或已过期',
    'console.tenantDisabled': '租户已停用',
    'console.passwordUnchanged': '新密码不能与当前密码相同',
    'console.otpRequired': '请先完成验证码校验',
    'console.otpInvalid': '验证码无效或已过期',
    'console.nav.home': '首页',
    'console.nav.iam': '角色与权限',
    'console.nav.tenants': '租户',
    'console.nav.audit': '审计',
    'console.nav.settings': '设置',
    'console.nav.dictionaries': '字典'
  },
  'en-US': {
    'console.roleInUse': 'Role is still in use',
    'console.lastOwner': 'Cannot remove the last owner',
    'console.invalidInvitation': 'Invitation is invalid or expired',
    'console.tenantDisabled': 'Tenant is disabled',
    'console.passwordUnchanged': 'The new password must differ from the current password',
    'console.otpRequired': 'Verification code is required',
    'console.otpInvalid': 'The verification code is invalid or has expired',
    'console.nav.home': 'Home',
    'console.nav.iam': 'Roles & permissions',
    'console.nav.tenants': 'Tenants',
    'console.nav.audit': 'Audit',
    'console.nav.settings': 'Settings',
    'console.nav.dictionaries': 'Dictionaries'
  }
}
