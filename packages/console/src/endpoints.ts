/**
 * Declared HTTP endpoints for Console domains.
 *
 * Every route is registered through ApiRegistry with an explicit access policy and
 * audit declaration. Domain rules stay in services; this file only maps
 * transport requests to service calls.
 */
import { randomUUID } from 'node:crypto'
import {
  AuthorizationError,
  NotFoundError,
  normalizePageQuery,
  type AuthorizationContext,
  type RequestContext
} from '@comlino/base'
import type { ApiRegistry, RouteRequest } from '@comlino/service'
import { headerValue } from '@comlino/service/context'
import { toCsv } from '@comlino/service/transfer'
import type { IdentityService } from './identity/service.js'
import type { IamService } from './iam/service.js'
import type { ResourceService } from './resource/service.js'
import type { NavigationService } from './navigation/service.js'
import type { DictionaryService } from './dictionary/service.js'
import type { SettingsService } from './settings/service.js'
import type { TenantService } from './tenant/service.js'
import type { OrganizationService } from './organization/service.js'
import type { WorkspaceService } from './workspace/service.js'
import type { ProjectService } from './project/service.js'
import type { AuditService } from './audit/service.js'
import type { FileService } from './file/service.js'
import type { SecurityService } from '@comlino/core/security'

const LOGIN_SCHEMA = {
  type: 'object',
  required: ['username', 'password'],
  properties: { username: { type: 'string', minLength: 3 }, password: { type: 'string', minLength: 8 } },
  additionalProperties: false
}
const REGISTER_SCHEMA = {
  type: 'object',
  required: ['username', 'password'],
  properties: {
    username: { type: 'string', minLength: 3 },
    password: { type: 'string', minLength: 8 },
    displayName: { type: 'string' },
    email: { type: 'string' },
    locale: { type: 'string' },
    timezone: { type: 'string' }
  },
  additionalProperties: false
}

function authorizationOf(request: RouteRequest): AuthorizationContext {
  if (!request.authorization) throw new AuthorizationError()
  return request.authorization
}

function tenantOf(context: RequestContext): string | undefined {
  return 'tenantId' in context.scope ? context.scope.tenantId : undefined
}

function queryOf(request: RouteRequest): Record<string, unknown> {
  return (request.query ?? {}) as Record<string, unknown>
}

/** Register `/api/auth/*` routes. */
export function registerIdentityEndpoints(api: ApiRegistry, identity: IdentityService): void {
  api.register({
    id: 'identity.auth.register',
    method: 'POST',
    path: '/api/auth/register',
    access: { type: 'public' },
    schema: { body: REGISTER_SCHEMA },
    successStatus: 201,
    handler: async (request) => identity.register(request.body as never)
  })
  api.register({
    id: 'identity.auth.login',
    method: 'POST',
    path: '/api/auth/login',
    access: { type: 'public' },
    schema: { body: LOGIN_SCHEMA },
    handler: async (request) => {
      const body = request.body as { username: string; password: string }
      return identity.login({ ...body, ip: request.context.ip, userAgent: request.context.userAgent })
    }
  })
  api.register({
    id: 'identity.auth.logout',
    method: 'POST',
    path: '/api/auth/logout',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const header = headerValue(request.headers, 'authorization')
      const token = header?.replace(/^Bearer\s+/i, '')
      if (token) await identity.logout(token)
      return { loggedOut: true }
    }
  })
  api.register({
    id: 'identity.auth.me',
    method: 'GET',
    path: '/api/auth/me',
    access: { type: 'authenticated' },
    handler: (request) => identity.me(request.context.principal)
  })
  api.register({
    id: 'identity.auth.sessions',
    method: 'GET',
    path: '/api/auth/sessions',
    access: { type: 'authenticated' },
    handler: (request) => identity.listSessions(request.context.principal)
  })
  api.register({
    id: 'identity.auth.session.revoke',
    method: 'DELETE',
    path: '/api/auth/sessions/:id',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await identity.revokeSession(request.context.principal, id)
      return { revoked: true }
    }
  })
  api.register({
    id: 'identity.auth.password.change',
    method: 'POST',
    path: '/api/auth/password',
    access: { type: 'authenticated' },
    schema: {
      body: {
        type: 'object',
        required: ['currentPassword', 'newPassword'],
        properties: { currentPassword: { type: 'string' }, newPassword: { type: 'string', minLength: 8 } },
        additionalProperties: false
      }
    },
    handler: async (request) => {
      const body = request.body as { currentPassword: string; newPassword: string }
      await identity.changePassword(request.context.principal, body.currentPassword, body.newPassword)
      return { changed: true }
    }
  })
  api.register({
    id: 'identity.auth.apikey.create',
    method: 'POST',
    path: '/api/auth/api-keys',
    access: { type: 'authenticated' },
    successStatus: 201,
    schema: {
      body: {
        type: 'object',
        required: ['name'],
        properties: { name: { type: 'string' }, ttlMs: { type: 'integer', minimum: 1000 } },
        additionalProperties: false
      }
    },
    handler: (request) =>
      identity.createApiKey(request.context.principal, request.body as { name: string; ttlMs?: number })
  })
  api.register({
    id: 'identity.auth.apikey.revoke',
    method: 'DELETE',
    path: '/api/auth/api-keys/:id',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await identity.revokeApiKey(request.context.principal, id)
      return { revoked: true }
    }
  })
}

/** Register `/api/iam/*` routes. */
export function registerIamEndpoints(api: ApiRegistry, iam: IamService): void {
  api.register({
    id: 'iam.roles.list',
    method: 'GET',
    path: '/api/iam/roles',
    access: { type: 'resource', resource: 'iam.role:list', scope: 'tenant' },
    handler: (request) => iam.listRoles(tenantOf(request.context) ?? queryOf(request).tenantId as string | undefined)
  })
  api.register({
    id: 'iam.roles.create',
    method: 'POST',
    path: '/api/iam/roles',
    access: { type: 'resource', resource: 'iam.role:create', scope: 'tenant' },
    successStatus: 201,
    schema: {
      body: {
        type: 'object',
        required: ['code', 'name'],
        properties: { code: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' } },
        additionalProperties: false
      }
    },
    handler: (request) =>
      iam.createRole({ ...(request.body as { code: string; name: string; description?: string }), tenantId: tenantOf(request.context) })
  })
  api.register({
    id: 'iam.roles.update',
    method: 'PATCH',
    path: '/api/iam/roles/:id',
    access: { type: 'resource', resource: 'iam.role:update', scope: 'tenant' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await iam.updateRole(id, request.body as never)
      return { updated: true }
    }
  })
  api.register({
    id: 'iam.roles.delete',
    method: 'DELETE',
    path: '/api/iam/roles/:id',
    access: { type: 'resource', resource: 'iam.role:delete', scope: 'tenant' },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await iam.deleteRole(id)
      return { deleted: true }
    }
  })
  api.register({
    id: 'iam.roles.grants.list',
    method: 'GET',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    handler: (request) => iam.listGrants((request.params as { id: string }).id)
  })
  api.register({
    id: 'iam.roles.grants.set',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
    handler: async (request) => {
      await iam.setGrants((request.params as { id: string }).id, (request.body as { grants: never[] }).grants ?? [])
      return { updated: true }
    }
  })
  api.register({
    id: 'iam.bindings.list',
    method: 'GET',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:list', scope: 'tenant' },
    handler: (request) => iam.listBindings(queryOf(request).roleId as string | undefined)
  })
  api.register({
    id: 'iam.bindings.create',
    method: 'POST',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:create', scope: 'tenant' },
    successStatus: 201,
    handler: (request) => iam.createBinding(request.body as never)
  })
  api.register({
    id: 'iam.bindings.revoke',
    method: 'DELETE',
    path: '/api/iam/bindings/:id',
    access: { type: 'resource', resource: 'iam.binding:revoke', scope: 'tenant' },
    handler: async (request) => {
      await iam.revokeBinding((request.params as { id: string }).id)
      return { revoked: true }
    }
  })

}

/** Register the IAM resource catalog route. */
export function registerResourceEndpoint(api: ApiRegistry, resources: ResourceService): void {
  api.register({
    id: 'iam.resources.catalog',
    method: 'GET',
    path: '/api/iam/resources',
    access: { type: 'resource', resource: 'iam.resource:list', scope: 'tenant' },
    handler: () => resources.list()
  })
}

/** Register `/api/system/navigation` routes. */
export function registerNavigationEndpoints(api: ApiRegistry, navigation: NavigationService, iam: IamService): void {
  api.register({
    id: 'system.navigation.list',
    method: 'GET',
    path: '/api/system/navigation',
    access: { type: 'resource', resource: 'system.navigation:list', scope: 'tenant' },
    handler: async (request) => {
      const allowed = await iam.effectiveResourceCodes(request.context.principal, request.context.scope)
      return navigation.visible(allowed)
    }
  })
  api.register({
    id: 'system.navigation.update',
    method: 'PATCH',
    path: '/api/system/navigation/:code',
    access: { type: 'resource', resource: 'system.navigation:update', scope: 'tenant' },
    handler: async (request) => {
      await navigation.update((request.params as { code: string }).code, request.body as never)
      return { updated: true }
    }
  })
}

/** Register `/api/system/dictionaries` routes. */
export function registerDictionaryEndpoints(api: ApiRegistry, dictionaries: DictionaryService): void {
  api.register({
    id: 'system.dictionaries.list',
    method: 'GET',
    path: '/api/system/dictionaries',
    access: { type: 'resource', resource: 'system.dictionary:list', scope: 'tenant' },
    handler: (request) => dictionaries.list(tenantOf(request.context))
  })
  api.register({
    id: 'system.dictionaries.manage',
    method: 'PUT',
    path: '/api/system/dictionaries/:namespace/:code',
    access: { type: 'resource', resource: 'system.dictionary:manage', scope: 'tenant' },
    handler: async (request) => {
      const params = request.params as { namespace: string; code: string }
      const body = request.body as { items: Array<{ value: string; labelI18n: Record<string, string>; sortOrder?: number }> }
      await dictionaries.setItems({
        tenantId: tenantOf(request.context),
        namespace: params.namespace,
        code: params.code,
        items: body.items,
        actorId: request.context.principal.id
      })
      return { updated: true }
    }
  })
}

/** Register `/api/system/settings` and preference routes. */
export function registerSettingsEndpoints(api: ApiRegistry, settings: SettingsService): void {
  api.register({
    id: 'system.settings.list',
    method: 'GET',
    path: '/api/system/settings',
    access: { type: 'resource', resource: 'system.setting:list', scope: 'tenant' },
    handler: (request) => settings.list({ tenantId: tenantOf(request.context), locale: request.context.locale })
  })
  api.register({
    id: 'system.settings.update',
    method: 'PUT',
    path: '/api/system/settings/:key',
    access: { type: 'resource', resource: 'system.setting:update', scope: 'tenant' },
    handler: async (request) => {
      const body = request.body as { value: unknown; scope: 'app' | 'tenant' }
      await settings.set({
        key: (request.params as { key: string }).key,
        scopeKey: body.scope,
        tenantId: tenantOf(request.context),
        value: body.value,
        actor: authorizationOf(request)
      })
      return { updated: true }
    }
  })
  api.register({
    id: 'profile.preferences.list',
    method: 'GET',
    path: '/api/profile/preferences',
    access: { type: 'resource', resource: 'profile.setting:read', scope: 'tenant' },
    handler: (request) => settings.list({ tenantId: tenantOf(request.context), userId: request.context.principal.id })
  })
  api.register({
    id: 'profile.preferences.update',
    method: 'PUT',
    path: '/api/profile/preferences/:key',
    access: { type: 'resource', resource: 'profile.setting:update', scope: 'tenant' },
    handler: async (request) => {
      await settings.set({
        key: (request.params as { key: string }).key,
        scopeKey: 'user',
        tenantId: tenantOf(request.context),
        userId: request.context.principal.id,
        value: (request.body as { value: unknown }).value,
        actor: authorizationOf(request)
      })
      return { updated: true }
    }
  })
}

/** Register `/api/tenants/*` and invitation routes. */
export function registerTenantEndpoints(
  api: ApiRegistry,
  tenants: TenantService,
  security: SecurityService
): void {
  api.register({
    id: 'tenant.tenants.list',
    method: 'GET',
    path: '/api/tenants',
    access: { type: 'resource', resource: 'tenant.tenant:list', scope: 'tenant' },
    handler: (request) =>
      request.context.principal.kind === 'user'
        ? tenants.listForUser(request.context.principal.id)
        : tenants.list({ includeDisabled: true })
  })
  api.register({
    id: 'tenant.tenants.create',
    method: 'POST',
    path: '/api/tenants',
    access: { type: 'authenticated' },
    successStatus: 201,
    schema: {
      body: {
        type: 'object',
        required: ['name', 'code'],
        properties: {
          name: { type: 'string' },
          code: { type: 'string' },
          type: { type: 'string', enum: ['PERSONAL', 'TEAM', 'ENTERPRISE'] }
        },
        additionalProperties: false
      }
    },
    handler: (request) => {
      const body = request.body as { name: string; code: string; type?: 'PERSONAL' | 'TEAM' | 'ENTERPRISE' }
      return tenants.create({ ...body, ownerUserId: request.context.principal.id, actorId: request.context.principal.id })
    }
  })
  api.register({
    id: 'tenant.tenants.read',
    method: 'GET',
    path: '/api/tenants/:id',
    access: { type: 'resource', resource: 'tenant.tenant:read', scope: 'tenant' },
    handler: (request) => {
      const id = (request.params as { id: string }).id
      const selected = tenantOf(request.context)
      if (selected && selected !== id) throw new NotFoundError()
      return tenants.get(id)
    }
  })
  api.register({
    id: 'tenant.tenants.disable',
    method: 'POST',
    path: '/api/tenants/:id/disable',
    access: { type: 'resource', resource: 'tenant.tenant:disable', scope: 'tenant' },
    handler: async (request) => {
      await tenants.disable((request.params as { id: string }).id, request.context.principal.id)
      return { disabled: true }
    }
  })
  api.register({
    id: 'tenant.tenants.transfer',
    method: 'POST',
    path: '/api/tenants/:id/owner',
    access: { type: 'resource', resource: 'tenant.tenant:transfer', scope: 'tenant' },
    handler: async (request) => {
      await tenants.transferOwner(
        (request.params as { id: string }).id,
        (request.body as { userId: string }).userId,
        request.context.principal.id
      )
      return { transferred: true }
    }
  })
  api.register({
    id: 'tenant.members.list',
    method: 'GET',
    path: '/api/tenants/:id/members',
    access: { type: 'resource', resource: 'tenant.membership:list', scope: 'tenant' },
    handler: (request) => tenants.memberships((request.params as { id: string }).id)
  })
  api.register({
    id: 'tenant.members.invite',
    method: 'POST',
    path: '/api/tenants/:id/invitations',
    access: { type: 'resource', resource: 'tenant.membership:invite', scope: 'tenant' },
    successStatus: 201,
    handler: async (request) => {
      const tenantId = (request.params as { id: string }).id
      const body = request.body as { identity: string; roleTemplateRef?: string }
      const token = security.tokens.randomToken(32)
      const invitation = await tenants.invite(
        {
          tenantId,
          identity: body.identity,
          invitedBy: request.context.principal.id,
          roleTemplateRef: body.roleTemplateRef
        },
        security.tokens.digestToken(token)
      )
      return { ...invitation, token }
    }
  })
  api.register({
    id: 'tenant.invitations.accept',
    method: 'POST',
    path: '/api/invitations/accept',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const token = (request.body as { token: string }).token
      return tenants.acceptInvitation({
        tokenHash: security.tokens.digestToken(token),
        userId: request.context.principal.id
      })
    }
  })
  api.register({
    id: 'tenant.members.remove',
    method: 'DELETE',
    path: '/api/tenants/:id/members/:userId',
    access: { type: 'resource', resource: 'tenant.membership:remove', scope: 'tenant' },
    handler: async (request) => {
      const params = request.params as { id: string; userId: string }
      await tenants.removeMember(params.id, params.userId, request.context.principal.id)
      return { removed: true }
    }
  })
}

/** Register `/api/organizations/*` routes. */
export function registerOrganizationEndpoints(api: ApiRegistry, organizations: OrganizationService): void {
  api.register({
    id: 'organization.organizations.list',
    method: 'GET',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:list', scope: 'tenant' },
    handler: (request) => organizations.list(tenantOf(request.context)!)
  })
  api.register({
    id: 'organization.organizations.create',
    method: 'POST',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:create', scope: 'tenant' },
    successStatus: 201,
    handler: (request) => {
      const body = request.body as { code: string; name: string; parentId?: string }
      return organizations.create({ ...body, tenantId: tenantOf(request.context)!, actorId: request.context.principal.id })
    }
  })
  api.register({
    id: 'organization.members.add',
    method: 'POST',
    path: '/api/organizations/:id/members',
    access: { type: 'resource', resource: 'organization.member:add', scope: 'tenant' },
    handler: async (request) => {
      await organizations.addMember({
        tenantId: tenantOf(request.context)!,
        organizationId: (request.params as { id: string }).id,
        userId: (request.body as { userId: string }).userId
      })
      return { added: true }
    }
  })
}

/** Register `/api/workspaces` routes. */
export function registerWorkspaceEndpoints(api: ApiRegistry, workspaces: WorkspaceService): void {
  api.register({
    id: 'workspace.workspaces.list',
    method: 'GET',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:list', scope: 'tenant' },
    handler: (request) => workspaces.list(tenantOf(request.context)!)
  })
  api.register({
    id: 'workspace.workspaces.create',
    method: 'POST',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:create', scope: 'tenant' },
    successStatus: 201,
    handler: (request) => {
      const body = request.body as { code: string; name: string }
      return workspaces.create({ ...body, tenantId: tenantOf(request.context)!, actorId: request.context.principal.id })
    }
  })
}

/** Register `/api/workspaces/:id/projects` routes. */
export function registerProjectEndpoints(api: ApiRegistry, projects: ProjectService): void {
  api.register({
    id: 'project.projects.list',
    method: 'GET',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:list', scope: 'workspace' },
    handler: (request) =>
      projects.list(tenantOf(request.context)!, (request.params as { workspaceId: string }).workspaceId)
  })
  api.register({
    id: 'project.projects.create',
    method: 'POST',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:create', scope: 'workspace' },
    successStatus: 201,
    handler: (request) => {
      const body = request.body as { code: string; name: string }
      return projects.create({
        ...body,
        tenantId: tenantOf(request.context)!,
        workspaceId: (request.params as { workspaceId: string }).workspaceId,
        actorId: request.context.principal.id
      })
    }
  })
}

/** Register `/api/audit/*` routes. */
export function registerAuditEndpoints(api: ApiRegistry, audit: AuditService): void {
  api.register({
    id: 'audit.operations.list',
    method: 'GET',
    path: '/api/audit/operations',
    access: { type: 'resource', resource: 'audit.operation:list', scope: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      return audit.listOperations({
        tenantId: (query.tenantId as string | undefined) ?? tenantOf(request.context),
        actorId: query.actorId as string | undefined,
        action: query.action as string | undefined,
        success: query.success === undefined ? undefined : query.success === 'true' || query.success === true,
        query: { page: query.page as number, pageSize: query.pageSize as number, sort: query.sort as never }
      })
    }
  })
  api.register({
    id: 'audit.logins.list',
    method: 'GET',
    path: '/api/audit/logins',
    access: { type: 'resource', resource: 'audit.login:list', scope: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      return audit.listLogins({
        userId: query.userId as string | undefined,
        success: query.success === undefined ? undefined : query.success === 'true' || query.success === true,
        query: { page: query.page as number, pageSize: query.pageSize as number }
      })
    }
  })
  api.register({
    id: 'audit.operations.export',
    method: 'GET',
    path: '/api/audit/operations/export',
    access: { type: 'resource', resource: 'audit.operation:export', scope: 'tenant' },
    responseMode: 'native',
    handler: async (request) => {
      const result = await audit.listOperations({
        tenantId: tenantOf(request.context),
        query: { page: 1, pageSize: 200, sort: [{ field: 'occurredAt', direction: 'desc' }] }
      })
      const csv = toCsv(
        result.items.map((item) => ({ ...item })),
        [
          { key: 'occurredAt', header: 'time' },
          { key: 'actorId', header: 'actor' },
          { key: 'action', header: 'action' },
          { key: 'resource', header: 'resource' },
          { key: 'targetId', header: 'target' },
          { key: 'resultCode', header: 'code' },
          { key: 'success', header: 'success' }
        ]
      )
      return { statusCode: 200, headers: { 'content-type': 'text/csv; charset=utf-8' }, body: csv }
    }
  })
}

/** Register `/api/files/*` routes. */
export function registerFileEndpoints(api: ApiRegistry, files: FileService): void {
  api.register({
    id: 'cm.files.list',
    method: 'GET',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:list', scope: 'tenant' },
    handler: (request) => {
      const query = queryOf(request)
      return files.list(authorizationOf(request), {
        page: query.page as number,
        pageSize: query.pageSize as number,
        sort: query.sort as never
      })
    }
  })
  api.register({
    id: 'cm.files.upload',
    method: 'POST',
    path: '/api/files',
    access: { type: 'resource', resource: 'cm.file:upload', scope: 'tenant' },
    successStatus: 201,
    handler: async (request) => {
      const raw = request.raw as { file?: () => Promise<{ filename: string; mimetype: string; toBuffer(): Promise<Buffer> } | undefined> }
      const part = await raw.file?.()
      if (!part) throw new NotFoundError(undefined, { reason: 'file part missing' })
      const buffer = await part.toBuffer()
      return files.upload(authorizationOf(request), buffer, { name: part.filename, mime: part.mimetype })
    }
  })
  api.register({
    id: 'cm.files.download',
    method: 'GET',
    path: '/api/files/:id/download',
    access: { type: 'resource', resource: 'cm.file:download', scope: 'tenant' },
    responseMode: 'stream',
    handler: async (request) => {
      const result = await files.download(authorizationOf(request), (request.params as { id: string }).id)
      return { body: result.stream, contentType: result.file.mime, fileName: result.file.name }
    }
  })
  api.register({
    id: 'cm.files.delete',
    method: 'DELETE',
    path: '/api/files/:id',
    access: { type: 'resource', resource: 'cm.file:delete', scope: 'tenant' },
    handler: async (request) => {
      await files.delete(authorizationOf(request), (request.params as { id: string }).id)
      return { deleted: true }
    }
  })
}

export { randomUUID, normalizePageQuery }
