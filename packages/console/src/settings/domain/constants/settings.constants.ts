/**
 * Setting resource codes.
 *
 * `system.setting:*` covers tenant-level configuration; `profile.setting:*`
 * covers the caller's own preferences. Both are tenant-scoped resources.
 */
export const SETTING_LIST = 'system.setting:list'
export const SETTING_UPDATE = 'system.setting:update'
export const PROFILE_SETTING_READ = 'profile.setting:read'
export const PROFILE_SETTING_UPDATE = 'profile.setting:update'
