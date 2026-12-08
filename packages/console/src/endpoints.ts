/**
 * Declared HTTP endpoints for Console domains.
 *
 * Every route is registered through ApiRegistry with an explicit access policy and
 * audit declaration. Domain rules stay in services; this file only maps
 * transport requests to service calls.
 */
import {
  AuthorizationError,
  NotFoundError,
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
import type { TenantProfileService } from './tenant/profile-service.js'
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

const ROLE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    description: { type: 'string' },
    status: { type: 'string', enum: ['ACTIVE', 'DISABLED'] }
  },
  additionalProperties: false
}
const GRANTS_SCHEMA = {
  type: 'object',
  required: ['grants'],
  properties: {
    grants: {
      type: 'array',
      items: {
        type: 'object',
        required: ['resourceKey'],
        properties: {
          resourceKey: { type: 'string' },
          effect: { type: 'string', enum: ['ALLOW', 'DENY'] },
          dataPolicyId: { type: 'string' },
          fieldPolicy: { type: 'object' }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
}
const BINDING_SCHEMA = {
  type: 'object',
  required: ['roleId', 'subjectType', 'subjectId', 'scope'],
  properties: {
    roleId: { type: 'string', minLength: 1 },
    subjectType: { type: 'string', enum: ['user', 'membership', 'organization', 'service'] },
    subjectId: { type: 'string', minLength: 1 },
    scope: {
      type: 'object',
      required: ['type'],
      properties: {
        type: { type: 'string', enum: ['system', 'platform', 'tenant', 'organization', 'workspace', 'project'] },
        tenantId: { type: 'string' },
        organizationId: { type: 'string' },
        workspaceId: { type: 'string' },
        projectId: { type: 'string' }
      },
      additionalProperties: false
    },
    validFrom: { type: 'string', format: 'date-time' },
    validUntil: { type: 'string', format: 'date-time' }
  },
  additionalProperties: false
}
const NAVIGATION_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    labelOverride: { type: 'string' },
    sortOrder: { type: 'integer' },
    enabled: { type: 'boolean' },
    parentCode: { type: ['string', 'null'] }
  },
  additionalProperties: false
}
const DICTIONARY_SCHEMA = {
  type: 'object',
  required: ['items'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: ['value', 'labelI18n'],
        properties: {
          value: { type: 'string', minLength: 1 },
          labelI18n: { type: 'object', additionalProperties: { type: 'string' } },
          sortOrder: { type: 'integer' }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
}
const SETTING_UPDATE_SCHEMA = {
  type: 'object',
  required: ['value', 'scope'],
  properties: {
    scope: { type: 'string', enum: ['app', 'tenant'] },
    value: {}
  },
  additionalProperties: false
}
const PREFERENCE_UPDATE_SCHEMA = {
  type: 'object',
  required: ['value'],
  properties: { value: {} },
  additionalProperties: false
}
const TENANT_TRANSFER_SCHEMA = {
  type: 'object',
  required: ['userId'],
  properties: { userId: { type: 'string', minLength: 1 } },
  additionalProperties: false
}
const INVITATION_CREATE_SCHEMA = {
  type: 'object',
  required: ['identity'],
  properties: {
    identity: { type: 'string', minLength: 1 },
    roleTemplateRef: { type: 'string' }
  },
  additionalProperties: false
}
const INVITATION_ACCEPT_SCHEMA = {
  type: 'object',
  required: ['token'],
  properties: { token: { type: 'string', minLength: 1 } },
  additionalProperties: false
}
const PROFILE_UPDATE_SCHEMA = {
  type: 'object',
  properties: {
    displayName: { type: 'string' },
    avatar: { type: 'string' },
    description: { type: 'string' },
    contactName: { type: 'string' },
    contactEmail: { type: 'string' },
    locale: { type: 'string' },
    timezone: { type: 'string' },
    legalName: { type: 'string' },
    registrationNo: { type: 'string' },
    industry: { type: 'string' },
    address: { type: 'string' },
    metadata: { type: 'object' }
  },
  additionalProperties: false
}
const ORGANIZATION_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: {
    code: { type: 'string' },
    name: { type: 'string' },
    parentId: { type: 'string' }
  },
  additionalProperties: false
}
const ORGANIZATION_MEMBER_SCHEMA = {
  type: 'object',
  required: ['userId'],
  properties: { userId: { type: 'string', minLength: 1 } },
  additionalProperties: false
}
const WORKSPACE_CREATE_SCHEMA = {
  type: 'object',
  required: ['code', 'name'],
  properties: { code: { type: 'string' }, name: { type: 'string' } },
  additionalProperties: false
}
const PROJECT_CREATE_SCHEMA = WORKSPACE_CREATE_SCHEMA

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

function sessionTokenOf(headers: Record<string, string | string[] | undefined>): string | undefined {
  const authorization = headerValue(headers, 'authorization')
  const bearer = authorization?.replace(/^Bearer\s+/i, '')
  if (bearer) return bearer
  const cookie = headerValue(headers, 'cookie')
  return cookie
    ?.split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('comlino_session='))
    ?.slice('comlino_session='.length)
}

/** Reject tenant-specific mutations without a selected tenant or with a mismatched id. */
function assertTenant(context: RequestContext, id: string): string {
  const selected = tenantOf(context)
  if (!selected || selected !== id) throw new NotFoundError()
  return id
}

function requireTenant(context: RequestContext): string {
  const tenant = tenantOf(context)
  if (!tenant) throw new NotFoundError()
  return tenant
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
    // Native mode so the session cookie can be set: the Pactor login block posts
    // the form and then reloads, expecting the browser to carry a session. The
    // body keeps Comlino's Result envelope shape while adding Set-Cookie.
    responseMode: 'native',
    handler: async (request) => {
      const body = request.body as { username: string; password: string }
      const result = await identity.login({
        ...body,
        ip: request.context.ip,
        userAgent: request.context.userAgent
      })
      const maxAge = Math.max(
        0,
        Math.floor((new Date(result.expiresAt).getTime() - Date.now()) / 1000)
      )
      return {
        statusCode: 200,
        headers: {
          // Same token the body returns; `httpOnly` keeps it out of reach of
          // page scripts, `sameSite: lax` still allows top-level navigation.
          'set-cookie': [
            `comlino_session=${result.token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
          ].join(', ')
        },
        body: {
          success: true,
          code: 'OK',
          data: result,
          requestId: request.requestId
        }
      }
    }
  })
  api.register({
    id: 'identity.auth.logout',
    method: 'POST',
    path: '/api/auth/logout',
    access: { type: 'authenticated' },
    handler: async (request) => {
      const token = sessionTokenOf(request.headers)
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

  api.register({
    id: 'iam.users.list',
    method: 'GET',
    path: '/api/iam/users',
    access: { type: 'resource', resource: 'iam.user:list', scope: 'tenant' },
    handler: (request) => identity.listUsers(tenantOf(request.context))
  })
  api.register({
    id: 'iam.users.read',
    method: 'GET',
    path: '/api/iam/users/:id',
    access: { type: 'resource', resource: 'iam.user:read', scope: 'tenant' },
    handler: (request) =>
      identity.getUser((request.params as { id: string }).id, tenantOf(request.context))
  })
  api.register({
    id: 'iam.users.disable',
    method: 'POST',
    path: '/api/iam/users/:id/disable',
    access: { type: 'resource', resource: 'iam.user:disable', scope: 'tenant' },
    handler: async (request) => {
      await identity.disableUser(
        request.context.principal,
        (request.params as { id: string }).id,
        tenantOf(request.context)
      )
      return { disabled: true }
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
    schema: { body: ROLE_UPDATE_SCHEMA },
    handler: async (request) => {
      const { id } = request.params as { id: string }
      await iam.updateRole(id, request.body as never, tenantOf(request.context))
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
      await iam.deleteRole(id, tenantOf(request.context))
      return { deleted: true }
    }
  })
  api.register({
    id: 'iam.roles.grants.list',
    method: 'GET',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:read', scope: 'tenant' },
    handler: (request) => iam.listGrants((request.params as { id: string }).id, tenantOf(request.context))
  })
  api.register({
    id: 'iam.roles.grants.set',
    method: 'PUT',
    path: '/api/iam/roles/:id/grants',
    access: { type: 'resource', resource: 'iam.role:grant', scope: 'tenant' },
    schema: { body: GRANTS_SCHEMA },
    handler: async (request) => {
      await iam.setGrants((request.params as { id: string }).id, (request.body as { grants: never[] }).grants ?? [], tenantOf(request.context))
      return { updated: true }
    }
  })
  api.register({
    id: 'iam.bindings.list',
    method: 'GET',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:list', scope: 'tenant' },
    handler: (request) => iam.listBindings(queryOf(request).roleId as string | undefined, tenantOf(request.context))
  })
  api.register({
    id: 'iam.bindings.create',
    method: 'POST',
    path: '/api/iam/bindings',
    access: { type: 'resource', resource: 'iam.binding:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: BINDING_SCHEMA },
    handler: (request) => iam.createBinding(request.body as never, tenantOf(request.context))
  })
  api.register({
    id: 'iam.bindings.revoke',
    method: 'DELETE',
    path: '/api/iam/bindings/:id',
    access: { type: 'resource', resource: 'iam.binding:revoke', scope: 'tenant' },
    handler: async (request) => {
      await iam.revokeBinding((request.params as { id: string }).id, tenantOf(request.context))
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
    schema: { body: NAVIGATION_UPDATE_SCHEMA },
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
    schema: { body: DICTIONARY_SCHEMA },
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
    schema: { body: SETTING_UPDATE_SCHEMA },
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
    schema: { body: PREFERENCE_UPDATE_SCHEMA },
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
  security: SecurityService,
  options: { allowCreate?: boolean } = {}
): void {
  api.register({
    id: 'tenant.tenants.list',
    method: 'GET',
    path: '/api/tenants',
    // Self-scoped discovery: users only receive their own memberships, so a
    // tenant selector cannot be required before the first tenant is known.
    access: { type: 'authenticated' },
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
          type: { type: 'string', enum: ['PERSONAL', 'TEAM', 'ORGANIZATION', 'ENTERPRISE', 'OTHER'] }
        },
        additionalProperties: false
      }
    },
    handler: (request) => {
      if (options.allowCreate === false) throw new NotFoundError()
      const body = request.body as { name: string; code: string; type?: 'PERSONAL' | 'TEAM' | 'ORGANIZATION' | 'ENTERPRISE' | 'OTHER' }
      return tenants.create({ ...body, ownerUserId: request.context.principal.id, actorId: request.context.principal.id })
    }
  })
  api.register({
    id: 'tenant.tenants.read',
    method: 'GET',
    path: '/api/tenants/:id',
    access: { type: 'resource', resource: 'tenant.tenant:read', scope: 'tenant' },
    handler: (request) => tenants.get(assertTenant(request.context, (request.params as { id: string }).id))
  })
  api.register({
    id: 'tenant.tenants.disable',
    method: 'POST',
    path: '/api/tenants/:id/disable',
    access: { type: 'resource', resource: 'tenant.tenant:disable', scope: 'tenant' },
    handler: async (request) => {
      await tenants.disable(assertTenant(request.context, (request.params as { id: string }).id), request.context.principal.id)
      return { disabled: true }
    }
  })
  api.register({
    id: 'tenant.tenants.transfer',
    method: 'POST',
    path: '/api/tenants/:id/owner',
    access: { type: 'resource', resource: 'tenant.tenant:transfer', scope: 'tenant' },
    schema: { body: TENANT_TRANSFER_SCHEMA },
    handler: async (request) => {
      const body = request.body as { userId: string }
      await tenants.transferOwner(
        assertTenant(request.context, (request.params as { id: string }).id),
        body.userId,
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
    handler: (request) => tenants.memberships(assertTenant(request.context, (request.params as { id: string }).id))
  })
  api.register({
    id: 'tenant.members.invite',
    method: 'POST',
    path: '/api/tenants/:id/invitations',
    access: { type: 'resource', resource: 'tenant.membership:invite', scope: 'tenant' },
    successStatus: 201,
    schema: { body: INVITATION_CREATE_SCHEMA },
    handler: async (request) => {
      const tenantId = assertTenant(request.context, (request.params as { id: string }).id)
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
    schema: { body: INVITATION_ACCEPT_SCHEMA },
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
      await tenants.removeMember(assertTenant(request.context, params.id), params.userId, request.context.principal.id)
      return { removed: true }
    }
  })
}

/** Register `/api/tenants/:id/profile` routes. */
export function registerTenantProfileEndpoints(api: ApiRegistry, profiles: TenantProfileService): void {
  api.register({
    id: 'tenant.profile.read',
    method: 'GET',
    path: '/api/tenants/:id/profile',
    access: { type: 'resource', resource: 'tenant.profile:read', scope: 'tenant' },
    handler: (request) => profiles.get(assertTenant(request.context, (request.params as { id: string }).id))
  })
  api.register({
    id: 'tenant.profile.update',
    method: 'PUT',
    path: '/api/tenants/:id/profile',
    access: { type: 'resource', resource: 'tenant.profile:update', scope: 'tenant' },
    schema: { body: PROFILE_UPDATE_SCHEMA },
    handler: (request) => profiles.upsert(assertTenant(request.context, (request.params as { id: string }).id), request.body as never)
  })
}

/** Register `/api/organizations/*` routes. */
export function registerOrganizationEndpoints(api: ApiRegistry, organizations: OrganizationService): void {
  api.register({
    id: 'organization.organizations.list',
    method: 'GET',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:list', scope: 'tenant' },
    handler: (request) => organizations.list(requireTenant(request.context))
  })
  api.register({
    id: 'organization.organizations.create',
    method: 'POST',
    path: '/api/organizations',
    access: { type: 'resource', resource: 'organization.organization:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: ORGANIZATION_CREATE_SCHEMA },
    handler: (request) => {
      const body = request.body as { code: string; name: string; parentId?: string }
      return organizations.create({ ...body, tenantId: requireTenant(request.context), actorId: request.context.principal.id })
    }
  })
  api.register({
    id: 'organization.members.add',
    method: 'POST',
    path: '/api/organizations/:id/members',
    access: { type: 'resource', resource: 'organization.member:add', scope: 'tenant' },
    schema: { body: ORGANIZATION_MEMBER_SCHEMA },
    handler: async (request) => {
      await organizations.addMember({
        tenantId: requireTenant(request.context),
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
    handler: (request) => workspaces.list(requireTenant(request.context))
  })
  api.register({
    id: 'workspace.workspaces.create',
    method: 'POST',
    path: '/api/workspaces',
    access: { type: 'resource', resource: 'workspace.workspace:create', scope: 'tenant' },
    successStatus: 201,
    schema: { body: WORKSPACE_CREATE_SCHEMA },
    handler: (request) => {
      const body = request.body as { code: string; name: string }
      return workspaces.create({ ...body, tenantId: requireTenant(request.context), actorId: request.context.principal.id })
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
      projects.list(requireTenant(request.context), (request.params as { workspaceId: string }).workspaceId)
  })
  api.register({
    id: 'project.projects.create',
    method: 'POST',
    path: '/api/workspaces/:workspaceId/projects',
    access: { type: 'resource', resource: 'project.project:create', scope: 'workspace' },
    successStatus: 201,
    schema: { body: PROJECT_CREATE_SCHEMA },
    handler: (request) => {
      const body = request.body as { code: string; name: string }
      return projects.create({
        ...body,
        tenantId: requireTenant(request.context),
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
      const selected = tenantOf(request.context)
      const requested = query.tenantId as string | undefined
      if (selected && requested && selected !== requested) throw new NotFoundError()
      return audit.listOperations({
        tenantId: selected ?? requested,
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
      const raw = request.raw as {
        file?: () => Promise<{ filename: string; mimetype: string; file: AsyncIterable<Uint8Array> } | undefined>
      }
      const part = await raw.file?.()
      if (!part) throw new NotFoundError(undefined, { reason: 'file part missing' })
      return files.upload(authorizationOf(request), part.file, { name: part.filename, mime: part.mimetype })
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
