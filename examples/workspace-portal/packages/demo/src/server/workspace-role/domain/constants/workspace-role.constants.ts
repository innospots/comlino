export const WORKSPACE_ROLE_ADMIN = 'workspace-admin'
export const WORKSPACE_ROLE_MEMBER = 'workspace-member'
export const WORKSPACE_ROLE_VIEWER = 'workspace-viewer'
export const WORKSPACE_BASIC_ROLE = 'workspace-basic'

export const WORKSPACE_ROLE_CODES = [
  WORKSPACE_ROLE_ADMIN,
  WORKSPACE_ROLE_MEMBER,
  WORKSPACE_ROLE_VIEWER
] as const

export type WorkspaceRoleCode = (typeof WORKSPACE_ROLE_CODES)[number]

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRoleCode, string> = {
  [WORKSPACE_ROLE_ADMIN]: '空间管理员',
  [WORKSPACE_ROLE_MEMBER]: '空间成员',
  [WORKSPACE_ROLE_VIEWER]: '只读成员'
}

const SHELL_RESOURCES = [
  'console.home:read',
  'system.navigation:list',
  'workspace.workspace:list',
  'profile.setting:read',
  'profile.setting:update',
  'tenant.tenant:list',
  'tenant.tenant:read'
]

export const WORKSPACE_BASIC_RESOURCES = [...SHELL_RESOURCES]

const COMMON_WORKSPACE_RESOURCES = [
  'workspace.workspace:list',
  'workspace.member:list',
  'iam.user:list',
  'example.workspace.demo.note:read',
  'example.workspace.demo.report:read'
]

export const WORKSPACE_ROLE_RESOURCES: Record<WorkspaceRoleCode, string[]> = {
  [WORKSPACE_ROLE_ADMIN]: [
    ...COMMON_WORKSPACE_RESOURCES,
    'workspace.member:manage',
    'example.workspace.demo.note:manage'
  ],
  [WORKSPACE_ROLE_MEMBER]: [
    ...COMMON_WORKSPACE_RESOURCES,
    'example.workspace.demo.note:manage'
  ],
  [WORKSPACE_ROLE_VIEWER]: [...COMMON_WORKSPACE_RESOURCES]
}

export const MEMBER_ROLE_API_PATH = '/api/modules/example.workspace.demo/workspaces'
