import { SESSION_RESTRICTIONS } from '@comlino/base'
import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '@comlino/console'
import type { IamService } from '@comlino/console'

/** One route: `identity.auth.me`. Domain rules live in the service; this only maps transport. */
export function registerReadProfileEndpoint(api: ApiRegistry, identity: IdentityService, iam: IamService): void {
  api.register({
    id: 'identity.auth.me',
    method: 'GET',
    path: '/api/auth/me',
    access: { type: 'authenticated' },
    // A restricted session needs its own state (including expiry) to show the
    // password-change page, but never receives effective permissions.
    allowSessionRestrictions: [SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED],
    handler: async (request) => {
      const restricted =
        request.context.sessionRestrictions?.includes(SESSION_RESTRICTIONS.PASSWORD_CHANGE_REQUIRED) === true
      const permissions =
        iam && !restricted
          ? [...(await iam.effectiveResourceCodes(request.context.principal, request.context.scope))].sort()
          : []
      return {
        ...(await identity.me(request.context.principal)),
        // The caller's effective reach, resolved server-side: the scope ceiling the
        // token was issued for, and the resources their roles grant in that scope.
        realm: request.context.realm,
        scope: request.context.scope,
        permissions
      }
    }
  })
}
