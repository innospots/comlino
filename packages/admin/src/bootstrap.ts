import { ADMIN_RESOURCE_ALIASES } from './resources.js'
import { AdminUserRepository } from './identity/repository/admin-user.repository.js'
/**
 * Optional Admin bootstrap pipeline.
 *
 * Reads `config/bootstrap/roles.yaml` and `config/bootstrap/users.yaml` from the
 * application root. A missing file is not an error: bootstrap is opt-in.
 *
 * Order follows the reference console bootstrap:
 *   roles -> role grants -> users -> user role bindings
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import {
  IdentityService,
  IamService,
  type BindingInput,
  type GrantInput
} from '@comlino/console'
import type { ContributionSnapshot } from '@comlino/core/runtime'

/** One role declaration in roles.yaml. */
export interface AdminBootstrapRole {
  roleCode?: string
  code?: string
  roleName?: string
  name?: string
  nameEn?: string
  description?: string
  administrator?: boolean
  system?: boolean
  /** Flat Comlino resource codes; unknown codes are skipped with a warning. */
  resources?: ReadonlyArray<string>
  /** @deprecated use `resources`. */
  grants?: ReadonlyArray<string>
}

/** One user declaration in users.yaml. */
export interface AdminBootstrapUser {
  loginName?: string
  username?: string
  displayName?: string
  email?: string
  mobile?: string
  /** Free-form classification stored in adm_user.user_type; defaults to `opt`. */
  userType?: string
  /** Reserved effective scope/realm stored in adm_user.realm. */
  realm?: string
  password: string
  roleCodes?: ReadonlyArray<string>
  securityRealm?: string
  /**
   * Mark a newly created user as requiring a password change on first login.
   * Defaults to true for bootstrap default passwords; set false only for
   * controlled automation/test fixtures.
   */
  requirePasswordChange?: boolean
}

export interface AdminBootstrapFiles {
  roles: ReadonlyArray<AdminBootstrapRole>
  users: ReadonlyArray<AdminBootstrapUser>
}

export interface BootstrapSummary {
  roles: number
  users: number
  bindings: number
  skipped: string[]
}

export interface AdminBootstrapOptions {
  /** Application root; bootstrap files live under config/bootstrap/. */
  root: string
  /** Optional logger; defaults to console. */
  logger?: Pick<Console, 'info' | 'warn'>
}

/** Read the optional role/user files. */
export function readAdminBootstrapFiles(root: string): AdminBootstrapFiles {
  const dir = join(root, 'config', 'bootstrap')
  const read = (name: string): Record<string, unknown> | undefined => {
    const file = join(dir, name)
    if (!existsSync(file)) return undefined
    return parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  }
  const rolesDoc = read('roles.yaml')
  const usersDoc = read('users.yaml')
  const roles =
    rolesDoc?.enabled === false || !Array.isArray(rolesDoc?.roles)
      ? []
      : (rolesDoc.roles as AdminBootstrapRole[])
  const users =
    usersDoc?.enabled === false || !Array.isArray(usersDoc?.users)
      ? []
      : (usersDoc.users as AdminBootstrapUser[])
  return { roles, users }
}

/**
 * Apply Admin bootstrap. Idempotent: existing roles are updated, existing users
 * keep their password, and existing active bindings are not duplicated.
 */
export async function bootstrapAdmin(
  context: Context,
  options: AdminBootstrapOptions
): Promise<BootstrapSummary> {
  const logger = options.logger ?? console
  const files = readAdminBootstrapFiles(options.root)
  const summary: BootstrapSummary = { roles: 0, users: 0, bindings: 0, skipped: [] }
  if (files.roles.length === 0 && files.users.length === 0) return summary

  const iam = context.get('iam') as IamService
  const identity = context.get('identity') as IdentityService
  const database = context.get('database') as DatabaseService
  const config = context.get('config') as { config: { application: { id: string } } }
  const users = new AdminUserRepository(database, config.config.application.id)
  const snapshot = context.get('contributions') as ContributionSnapshot | undefined
  const allResources = (snapshot?.resources ?? []).map((resource) => resource.code)
  const resources = new Set(allResources)

  const roleIds = new Map<string, string>()
  for (const role of files.roles) {
    const code = role.roleCode ?? role.code
    if (!code) {
      summary.skipped.push('role without roleCode')
      continue
    }
    const name = role.roleName ?? role.name ?? code
    const existing = (await iam.listRoles()).find((entry) => entry.code === code)
    let roleId = existing?.id
    if (!roleId) {
      roleId = (await iam.createRole({
        code,
        name,
        ...(role.description !== undefined ? { description: role.description } : {}),
        system: role.system ?? true
      })).id
    } else if (existing?.status !== 'ACTIVE') {
      await iam.updateRole(roleId, { status: 'ACTIVE' })
    }
    roleIds.set(code, roleId)
    summary.roles += 1

    const wanted =
      role.administrator === true ? [...allResources] : [...(role.resources ?? role.grants ?? [])]
    const grants: GrantInput[] = []
    for (const resource of wanted) {
      const resourceKey = ADMIN_RESOURCE_ALIASES.get(resource) ?? resource
      if (!resources.has(resourceKey)) {
        summary.skipped.push(`role ${code}: unknown resource ${resource}`)
        continue
      }
      if (!grants.some((grant) => grant.resourceKey === resourceKey)) grants.push({ resourceKey })
    }
    await iam.setGrants(roleId, grants)
  }

  for (const user of files.users) {
    const username = user.loginName ?? user.username
    if (!username) {
      summary.skipped.push('user without loginName')
      continue
    }
    if (!user.password || user.password.length < 8) {
      summary.skipped.push(`user ${username}: password must be at least 8 characters`)
      continue
    }
    const existingUser = await findAdminUser(users, username)
    let userId = existingUser?.userId
    if (!userId) {
      try {
        const created = await identity.register(
          {
            username,
            password: user.password,
            ...(user.displayName !== undefined ? { displayName: user.displayName } : {}),
            ...(user.email !== undefined ? { email: user.email } : {})
          },
          {
            passwordChangeRequired: user.requirePasswordChange !== false,
            ...(user.userType !== undefined ? { userType: user.userType } : {}),
            ...(user.realm !== undefined ? { realm: user.realm } : {})
          }
        )
        userId = created.id
      } catch (error) {
        // Concurrent/previous startup: treat an existing username as idempotent.
        const raced = await findAdminUser(users, username)
        if (!raced) throw error
        userId = raced.userId
      }
    }
    summary.users += 1

    for (const roleCode of user.roleCodes ?? []) {
      const roleId = roleIds.get(roleCode)
      if (!roleId) {
        summary.skipped.push(`user ${username}: unknown role ${roleCode}`)
        continue
      }
      const bindings = await iam.listBindings(roleId)
      const exists = bindings.some(
        (binding) =>
          binding.subjectType === 'user' && binding.subjectId === userId && binding.status === 'ACTIVE'
      )
      if (exists) continue
      const binding: BindingInput = {
        roleId,
        subjectType: 'user',
        subjectId: userId,
        scope: { type: 'system' }
      }
      await iam.createBinding(binding)
      summary.bindings += 1
    }
  }

  if (summary.skipped.length > 0) {
    logger.warn(`[admin bootstrap] skipped: ${summary.skipped.join('; ')}`)
  }
  logger.info(
    `[admin bootstrap] roles=${summary.roles} users=${summary.users} bindings=${summary.bindings}`
  )
  return summary
}

async function findAdminUser(
  users: AdminUserRepository,
  username: string
): Promise<{ userId: string } | undefined> {
  const normalized = username.trim().toLowerCase()
  const user = await users.findByUsername(normalized)
  return user ? { userId: user.userId } : undefined
}
