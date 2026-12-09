import type { ApiRegistry } from '@comlino/service'
import { NotFoundError } from '@comlino/base'
import { scopeCookies, type CookiePolicy } from '@comlino/service/context'
import type { DatabaseService } from '@comlino/core/database'
import { ProjectEntity } from '../../project/domain/entity/index.js'
import { WorkspaceEntity } from '../../workspace/domain/entity/index.js'
import { TenantService } from '../../tenant/service/tenant.service.js'
import { SWITCH_SCOPE_SCHEMA } from '../domain/request/identity.schema.js'

/**
 * One route: `identity.auth.scope` — switch the active tenant/workspace/project.
 *
 * The selection lives in cookies so it survives navigation and stays out of URLs.
 * This endpoint is the only writer: it validates that the caller actually belongs
 * to the tenant and that the workspace/project chain exists inside it, then
 * rewrites the three cookies. Switching to a narrower or broader scope is the same
 * call; ids that are absent are cleared.
 *
 * Validation is deliberately done here rather than trusted from the cookie alone:
 * the cookie can be edited by the user, so every request re-resolves membership
 * during authorization anyway. This endpoint just avoids persisting an obviously
 * unusable selection.
 */
export function registerSwitchScopeEndpoint(
  api: ApiRegistry,
  tenants: TenantService,
  db: DatabaseService,
  cookie: CookiePolicy
): void {
  api.register({
    id: 'identity.auth.scope',
    method: 'POST',
    path: '/api/auth/scope',
    // Only a signed-in caller has a scope to switch.
    access: { type: 'authenticated' },
    schema: { body: SWITCH_SCOPE_SCHEMA },
    responseMode: 'native',
    handler: async (request) => {
      const body = request.body as { tenantId: string; workspaceId?: string; projectId?: string }
      const principal = request.context.principal

      // The caller must be an active member of the tenant they select.
      const membership = await tenants.findActiveMembership(principal.id, body.tenantId)
      if (!membership) throw new NotFoundError()

      if (body.workspaceId !== undefined) {
        const workspace = await db.withEntityManager((em) =>
          em.findOne(WorkspaceEntity, {
            tenantId: body.tenantId,
            workspaceId: body.workspaceId,
            status: 'ACTIVE'
          } as never)
        )
        if (!workspace) throw new NotFoundError()
      }
      if (body.projectId !== undefined) {
        if (body.workspaceId === undefined) throw new NotFoundError()
        const project = await db.withEntityManager((em) =>
          em.findOne(ProjectEntity, {
            tenantId: body.tenantId,
            workspaceId: body.workspaceId,
            projectId: body.projectId,
            status: 'ACTIVE'
          } as never)
        )
        if (!project) throw new NotFoundError()
      }

      const scope =
        body.projectId !== undefined && body.workspaceId !== undefined
          ? ({ type: 'project', tenantId: body.tenantId, workspaceId: body.workspaceId, projectId: body.projectId } as const)
          : body.workspaceId !== undefined
            ? ({ type: 'workspace', tenantId: body.tenantId, workspaceId: body.workspaceId } as const)
            : ({ type: 'tenant', tenantId: body.tenantId } as const)

      return {
        statusCode: 200,
        // Same protection as the session cookie: this deployment decides whether
        // the scope cookies are `Secure`, not the realm.
        // One header entry per cookie: folding them into a comma-separated
        // value is not legal for `set-cookie`.
        headers: { 'set-cookie': scopeCookies(scope, cookie) },
        body: {
          success: true,
          code: 'OK',
          data: { scope },
          requestId: request.requestId
        }
      }
    }
  })
}
