import { PortalUserEntity } from './entities.js'
/**
 * Optional Portal bootstrap pipeline.
 *
 * Reads `config/bootstrap/roles.yaml` and `config/bootstrap/users.yaml`.
 * Portal roles are tenant-scoped in Comlino, so role declarations are applied to
 * each bootstrapped user's provisioned tenant (personal/single mode).
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import {
  IdentityService,
  IamService,
  TenantService,
  type BindingInput,
  type GrantInput,
  type TenantType
} from '@comlino/console'
import type { ContributionSnapshot } from '@comlino/core/runtime'

export interface PortalBootstrapRole {
  roleCode?: string
  code?: string
  roleName?: string
  name?: string
  nameEn?: string
  description?: string
  administrator?: boolean
  resources?: ReadonlyArray<string>
  /** @deprecated use `resources`. */
  grants?: ReadonlyArray<string>
}

export interface PortalBootstrapUser {
  loginName?: string
  username?: string
  displayName?: string
  email?: string
  mobile?: string
  password: string
  roleCodes?: ReadonlyArray<string>
  securityRealm?: string
}

export interface PortalBootstrapFiles {
  roles: ReadonlyArray<PortalBootstrapRole>
  users: ReadonlyArray<PortalBootstrapUser>
}

export interface BootstrapSummary {
  roles: number
  users: number
  bindings: number
  skipped: string[]
}

export interface PortalBootstrapOptions {
  root: string
  /** Portal tenant mode; roles require a tenant, so multi mode only bootstraps users. */
  tenantMode?: 'personal' | 'single' | 'multi'
  tenant?: { code?: string; name?: string; type?: TenantType }
  logger?: Pick<Console, 'info' | 'warn'>
}

export function readPortalBootstrapFiles(root: string): PortalBootstrapFiles {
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
      : (rolesDoc.roles as PortalBootstrapRole[])
  const users =
    usersDoc?.enabled === false || !Array.isArray(usersDoc?.users)
      ? []
      : (usersDoc.users as PortalBootstrapUser[])
  return { roles, users }
}

/**
 * Apply Portal bootstrap. Users are created through the normal registration
 * pipeline so personal/single tenant provisioning and the owner role still run.
 * Declared roles are then created inside each user's tenant and bound.
 */
export async function bootstrapPortal(
  context: Context,
  options: PortalBootstrapOptions
): Promise<BootstrapSummary> {
  const logger = options.logger ?? console
  const files = readPortalBootstrapFiles(options.root)
  const summary: BootstrapSummary = { roles: 0, users: 0, bindings: 0, skipped: [] }
  if (files.roles.length === 0 && files.users.length === 0) return summary
  if (files.users.length === 0 && files.roles.length > 0) {
    summary.skipped.push('portal roles require at least one bootstrap user/tenant')
    logger.warn(`[portal bootstrap] skipped: ${summary.skipped.join('; ')}`)
    return summary
  }

  const identity = context.get('identity') as IdentityService
  const iam = context.get('iam') as IamService
  const tenants = context.get('tenants') as TenantService
  const database = context.get('database') as DatabaseService
  const config = context.get('config') as { config: { application: { id: string } } }
  const snapshot = context.get('contributions') as ContributionSnapshot | undefined
  const allResources = (snapshot?.resources ?? []).map((resource) => resource.code)
  const resources = new Set(allResources)
  const mode = options.tenantMode ?? 'personal'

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
    const existing = await findPortalUser(database, config.config.application.id, username)
    let userId = existing?.userId
    if (!userId) {
      try {
        const created = await identity.register({
          username,
          password: user.password,
          ...(user.displayName !== undefined ? { displayName: user.displayName } : {}),
          ...(user.email !== undefined ? { email: user.email } : {})
        })
        userId = created.id
      } catch (error) {
        const raced = await findPortalUser(database, config.config.application.id, username)
        if (!raced) throw error
        userId = raced.userId
      }
    }
    summary.users += 1

    const provisioned = await tenants.provisionUser({
      userId,
      ...(user.displayName !== undefined ? { displayName: user.displayName } : {}),
      mode,
      ...(options.tenant !== undefined ? { fixed: options.tenant } : {})
    })
    const tenantId = provisioned.tenantId
    if (!tenantId) {
      if (files.roles.length > 0) {
        summary.skipped.push(`user ${username}: no tenant for role binding (mode ${mode})`)
      }
      continue
    }

    const roleIds = new Map<string, string>()
    for (const role of files.roles) {
      const code = role.roleCode ?? role.code
      if (!code) {
        summary.skipped.push('role without roleCode')
        continue
      }
      const name = role.roleName ?? role.name ?? code
      const existingRole = (await iam.listRoles(tenantId)).find((entry) => entry.code === code)
      let roleId = existingRole?.id
      if (!roleId) {
        roleId = (await iam.createRole({
          tenantId,
          code,
          name,
          ...(role.description !== undefined ? { description: role.description } : {}),
          system: false
        })).id
      } else if (existingRole?.status !== 'ACTIVE') {
        await iam.updateRole(roleId, { status: 'ACTIVE' }, tenantId)
      }
      roleIds.set(code, roleId)
      summary.roles += 1

      const wanted =
        role.administrator === true ? [...allResources] : [...(role.resources ?? role.grants ?? [])]
      const grants: GrantInput[] = []
      for (const resource of wanted) {
        if (!resources.has(resource)) {
          summary.skipped.push(`role ${code}: unknown resource ${resource}`)
          continue
        }
        grants.push({ resourceKey: resource })
      }
      await iam.setGrants(roleId, grants, tenantId)
    }

    for (const roleCode of user.roleCodes ?? []) {
      const roleId = roleIds.get(roleCode)
      if (!roleId) {
        summary.skipped.push(`user ${username}: unknown role ${roleCode}`)
        continue
      }
      const bindings = await iam.listBindings(roleId, tenantId)
      const exists = bindings.some(
        (binding) =>
          binding.subjectType === 'user' && binding.subjectId === userId && binding.status === 'ACTIVE'
      )
      if (exists) continue
      const binding: BindingInput = {
        roleId,
        subjectType: 'user',
        subjectId: userId,
        scope: { type: 'tenant', tenantId }
      }
      await iam.createBinding(binding, tenantId)
      summary.bindings += 1
    }
  }

  if (summary.skipped.length > 0) {
    logger.warn(`[portal bootstrap] skipped: ${summary.skipped.join('; ')}`)
  }
  logger.info(
    `[portal bootstrap] roles=${summary.roles} users=${summary.users} bindings=${summary.bindings}`
  )
  return summary
}

async function findPortalUser(
  database: DatabaseService,
  applicationId: string,
  username: string
): Promise<{ userId: string } | undefined> {
  const normalized = username.trim().toLowerCase()
  const user = await database.withEntityManager((em) =>
    em.findOne(PortalUserEntity, { applicationId, usernameNormalized: normalized } as never)
  )
  return user ? { userId: (user as { userId: string }).userId } : undefined
}
