/**
 * Resources a plain tenant member receives.
 *
 * Deliberately small and read-mostly: joining a tenant through an invitation must
 * give the person a usable app (navigation and own profile) without
 * handing them administration. An inviter who needs more can name another role
 * through `roleTemplateRef`.
 */
export const MEMBER_RESOURCES: ReadonlyArray<string> = [
  'console.home:read',
  'system.navigation:list',
  'system.dictionary:list',
  'system.setting:list',
  'profile.setting:read',
  'profile.setting:update',
  'tenant.tenant:list',
  'tenant.tenant:read',
  'tenant.profile:read',
  'tenant.membership:list',
]

/** Role code a member receives when the invitation names no template. */
export const DEFAULT_MEMBER_ROLE = 'member'
