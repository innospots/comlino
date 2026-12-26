import type { RequestContext } from '@comlino/base'
import type { DatabaseService } from '@comlino/core/database'
import type { IamService, IdentityService, SafeUser } from '@comlino/console'

/** Input for creating an Admin user with optional system-scope role bindings. */
export interface CreateAdminUserInput {
  username: string
  password: string
  displayName?: string
  email?: string
  phone?: string
  /** Free-form user classification; defaults to `opt` (operations backend). */
  userType?: string
  /** Reserved effective scope/realm for the user. */
  realm?: string
  roleIds?: ReadonlyArray<string>
}

/** Dependencies for Admin user creation orchestration. */
export interface AdminUserServiceOptions {
  identity: IdentityService
  iam: IamService
  db: DatabaseService
}

/**
 * Admin-realm user creation.
 *
 * User + credential creation and role bindings share one outer transaction so
 * an unknown role, inactive role or unauthorized delegation rolls the new user
 * back instead of leaving a half-provisioned account. Created users always have
 * to replace the initial password on first login.
 */
export class AdminUserService {
  constructor(private readonly options: AdminUserServiceOptions) {}

  async createUser(actor: RequestContext, input: CreateAdminUserInput): Promise<SafeUser> {
    return this.options.db.transaction(actor, async () => {
      const created = await this.options.identity.register(
        {
          username: input.username,
          password: input.password,
          ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
          ...(input.email !== undefined ? { email: input.email } : {}),
          ...(input.phone !== undefined ? { phone: input.phone } : {})
        },
        {
          passwordChangeRequired: true,
          ...(input.userType !== undefined ? { userType: input.userType } : {}),
          ...(input.realm !== undefined ? { realm: input.realm } : {})
        }
      )
      for (const roleId of input.roleIds ?? []) {
        await this.options.iam.createBinding(
          {
            roleId,
            subjectType: 'user',
            subjectId: created.id,
            scope: { type: 'system' }
          },
          undefined,
          actor
        )
      }
      return created
    })
  }
}
