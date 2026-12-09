import type { ApiRegistry } from '@comlino/service'
import type { IdentityService } from '../service/identity.service.js'
import type { IamService } from '../../iam/service/iam.service.js'

/** One route: `identity.auth.me`. Domain rules live in the service; this only maps transport. */
export function registerReadProfileEndpoint(api: ApiRegistry, identity: IdentityService, iam: IamService): void {
  api.register({
    id: 'identity.auth.me',
    method: 'GET',
    path: '/api/auth/me',
    access: { type: 'authenticated' },
    handler: async (request) => ({
      ...(await identity.me(request.context.principal)),
      // The caller's effective reach, resolved server-side: the scope ceiling the
      // token was issued for, and the resources their roles grant in that scope.
      realm: request.context.realm,
      scope: request.context.scope,
      ...(iam
        ? {
            permissions: [
              ...(await iam.effectiveResourceCodes(request.context.principal, request.context.scope))
            ].sort()
          }
        : {})
    })
  })
}
