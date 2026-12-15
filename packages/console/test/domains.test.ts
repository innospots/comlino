import { portalRealmEntities, PortalRoleBindingEntity } from '@comlino/portal'
import { Context } from 'cordis'
import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest'
import {
  AUTHORIZATION_CONTEXT_BRAND,
  VERIFIED_DATA_SCOPE_BRAND,
  dataScopeFromScope,
  type AuthorizationContext,
  type Scope,
  type VerifiedDataScope
} from '@comlino/base'
import type { ContributionSnapshot } from '@comlino/core/runtime'
import type { FilterQuery } from '@mikro-orm/core'
import { createOrm, DatabaseService, type EntityClassLike } from '@comlino/core/database'
import {
  DictionaryService,
  IamService,
  NavigationService,
  ProjectRepository,
  ProjectService,
  SettingRepository,
  SettingsService,
  TenantProfileService,
  TenantService,
  WorkspaceRepository,
  WorkspaceService,
  consoleEntities,
  createOwnerInitializer,
} from '@comlino/console'

const snapshot = {
  entities: [],
  migrations: [],
  statusCodes: [],
  messages: [],
  resources: [
    {
      code: 'console.home:read',
      labelKey: 'console.resource.home.read',
      scope: 'tenant',
      targets: ['portal'],
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    },
    {
      code: 'iam.role:list',
      labelKey: 'console.resource.iam.role.list',
      scope: 'tenant',
      targets: ['portal'],
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    }
  ],
  settings: [
    {
      namespace: 'console',
      key: 'pagination.pageSize',
      type: 'number',
      defaultValue: 20,
      scopes: ['application', 'tenant', 'user'],
      labelKey: 'console.setting.pagination.pageSize',
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    },
    {
      namespace: 'console',
      key: 'file.maxBytes',
      type: 'number',
      defaultValue: 1024,
      scopes: ['application'],
      labelKey: 'console.setting.file.maxBytes',
      securityFloor: true,
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    }
  ],
  dictionaries: [
    {
      namespace: 'console',
      code: 'record-status',
      labelKey: 'console.dictionary.recordStatus',
      items: [{ value: 'ACTIVE', labelKey: 'console.dictionary.recordStatus.active' }],
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    }
  ],
  modules: [],
  navigation: [
    {
      code: 'console.home',
      labelKey: 'console.nav.home',
      resource: 'console.home:read',
      sortOrder: 0,
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    },
    {
      code: 'console.admin-only',
      labelKey: 'console.nav.admin',
      resource: 'iam.role:list',
      sortOrder: 1,
      owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
    }
  ],
  pages: []
} as unknown as ContributionSnapshot

let orm: Awaited<ReturnType<typeof createOrm>>
let db: DatabaseService

beforeAll(async () => {
  orm = await createOrm({
    database: { driver: 'sqlite', connection: { filename: ':memory:' }, options: { journalMode: 'DELETE', busyTimeoutMs: 0 } },
    entities: consoleEntities('portal', portalRealmEntities, { tenantProfile: true }) as EntityClassLike[],
    memory: true
  })
  db = new DatabaseService(new Context(), orm)
  await db.createSchema()
})

afterAll(async () => {
  await orm.close(true)
})

function context(tenantId = 't1', principalId = 'u1'): AuthorizationContext {
  return contextWithResource('console.home:read', tenantId, principalId)
}

function verifiedScope(scope: Scope) {
  const data = dataScopeFromScope(scope)
  return data.level === 'none' ? data : { ...data, [VERIFIED_DATA_SCOPE_BRAND]: true }
}

/** Branded context for a specific resource; repositories reject a mismatch. */
function contextWithResource(
  resource: string,
  tenantId = 't1',
  principalId = 'u1'
): AuthorizationContext {
  const scope = { type: 'tenant' as const, tenantId }
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'r',
    traceId: 't',
    principal: { id: principalId, kind: 'user' },
    scope,
    dataScope: verifiedScope(scope),
    locale: 'en-US',
    timezone: 'UTC',
    resource,
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

describe('console domain services', () => {

  it('keeps workspace and project codes unique within their parent scope', async () => {
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    const listContext = contextWithResource('workspace.workspace:list')
    const createContext = contextWithResource('workspace.workspace:create')
    const workspace = await workspaces.create(createContext, { code: 'w1', name: 'Workspace 1' })
    await expect(workspaces.create(createContext, { code: 'w1', name: 'Duplicate' })).rejects.toThrow(/CONFLICT/)
    expect((await workspaces.list(listContext)).map((row) => row.code)).toContain('w1')
    const projects = new ProjectService(new ProjectRepository(db))
    const projectScope = { type: 'workspace' as const, tenantId: 't1', workspaceId: workspace.id }
    const projectContext = {
      ...createContext,
      resource: 'project.project:create',
      scope: projectScope,
      dataScope: verifiedScope(projectScope)
    } as AuthorizationContext
    const projectListContext = { ...projectContext, resource: 'project.project:list' }
    await projects.create(projectContext, { code: 'p1', name: 'Project' })
    await expect(projects.create(projectContext, { code: 'p1', name: 'Duplicate' })).rejects.toThrow(/CONFLICT/)
    expect((await projects.list(projectListContext)).map((row) => row.code)).toContain('p1')
  })

  it('stores a generic tenant profile for any tenant type', async () => {
    const tenants = new TenantService({ applicationId: 'app', db })
    const tenant = await tenants.create({
      name: 'Profile Team',
      code: 'profile-team',
      type: 'TEAM',
      ownerUserId: 'u-profile'
    })
    const profiles = new TenantProfileService({ applicationId: 'app', db })
    await profiles.upsert(tenant.id, {
      displayName: 'Profile Team',
      legalName: 'Profile Team Ltd',
      registrationNo: 'REG-1'
    })
    expect(await profiles.get(tenant.id)).toMatchObject({
      tenantId: tenant.id,
      tenantType: 'TEAM',
      displayName: 'Profile Team',
      legalName: 'Profile Team Ltd'
    })
  })

  it('moves the owner IAM binding when ownership is transferred', async () => {
    const tenants = new TenantService({
      applicationId: 'app',
      db,
      initializer: createOwnerInitializer(snapshot, 'app', portalRealmEntities.iam, db)
    })
    const tenant = await tenants.create({ name: 'Transfer', code: 'transfer-owner', ownerUserId: 'u-owner' })
    await tenants.ensureMembership(tenant.id, 'u-next')
    await tenants.transferOwner(tenant.id, 'u-next', 'u-owner')
    const updated = await tenants.get(tenant.id)
    const bindings = await db.withEntityManager((em) =>
      em.find(PortalRoleBindingEntity, { tenantId: tenant.id, subjectType: 'membership' } as FilterQuery<PortalRoleBindingEntity>)
    )
    expect(bindings.find((binding) => binding.subjectId === updated.ownerMembershipId)?.status).toBe('ACTIVE')
    const previous = bindings.find((binding) => binding.subjectId !== updated.ownerMembershipId)
    expect(previous?.status).toBe('REVOKED')
  })

  it('isolates tenant listings by application', async () => {
    const first = new TenantService({ applicationId: 'app', db })
    const second = new TenantService({ applicationId: 'other-app', db })
    const shared = 'u-shared'
    const a = await first.create({ name: 'A', code: 'shared-user-a', ownerUserId: shared })
    await second.create({ name: 'B', code: 'shared-user-b', ownerUserId: shared })
    expect((await first.listForUser(shared)).map((tenant) => tenant.id)).toEqual([a.id])
  })

  it('provisions personal and single-team tenants idempotently', async () => {
    const tenants = new TenantService({ applicationId: 'app', db })
    const personal = await tenants.provisionUser({
      userId: 'u-personal',
      displayName: 'Personal User',
      mode: 'personal'
    })
    expect(personal.tenantId).toBeTruthy()
    expect((await tenants.listForUser('u-personal')).map((tenant) => tenant.type)).toEqual(['PERSONAL'])

    const first = await tenants.provisionUser({
      userId: 'u-team-owner',
      mode: 'single',
      fixed: { code: 'default-team', name: 'Default Team', type: 'TEAM' }
    })
    const second = await tenants.provisionUser({
      userId: 'u-team-member',
      mode: 'single',
      fixed: { code: 'default-team', name: 'Default Team', type: 'TEAM' }
    })
    expect(second.tenantId).toBe(first.tenantId)
    expect(await tenants.listForUser('u-team-member')).toHaveLength(1)
    expect(await tenants.listForUser('u-team-owner')).toHaveLength(1)
  })

  it('resolves settings with user > tenant > application precedence', async () => {
    const settings = new SettingsService({ applicationId: 'app', realm: 'portal', repository: new SettingRepository(db, { applicationId: 'app', realm: 'portal' }), snapshot })
    const actor = context()
    // Application-wide values are a system concern; a tenant actor may only write
    // its own tenant/user scopes (see settings-scope.test.ts).
    const systemActor = {
      ...actor,
      scope: { type: 'system' as const }
    } as AuthorizationContext
    await settings.set({ key: 'console.pagination.pageSize', scopeKey: 'app', value: 30, actor: systemActor })
    await settings.set({
      key: 'console.pagination.pageSize',
      scopeKey: 'tenant',
      tenantId: 't1',
      value: 40,
      actor
    })
    await settings.set({
      key: 'console.pagination.pageSize',
      scopeKey: 'user',
      tenantId: 't1',
      userId: 'u1',
      value: 50,
      actor
    })
    expect(await settings.get('console.pagination.pageSize', { tenantId: 't1', userId: 'u1' })).toBe(50)
    expect(await settings.get('console.pagination.pageSize', { tenantId: 't1' })).toBe(40)
    const adminSettings = new SettingsService({ applicationId: 'app', realm: 'admin', repository: new SettingRepository(db, { applicationId: 'app', realm: 'admin' }), snapshot })
    await adminSettings.set({
      key: 'console.pagination.pageSize',
      scopeKey: 'app',
      value: 10,
      actor: systemActor
    })
    expect(await settings.get('console.pagination.pageSize', { tenantId: 't1' })).toBe(40)
    expect(await adminSettings.get('console.pagination.pageSize')).toBe(10)
    await expect(
      settings.set({
        key: 'console.file.maxBytes',
        scopeKey: 'tenant',
        tenantId: 't1',
        value: 999999,
        actor
      })
    ).rejects.toThrow(/security floor/)
    await expect(
      settings.set({
        key: 'console.pagination.pageSize',
        scopeKey: 'tenant',
        value: 10,
        actor
      })
    ).rejects.toThrow(/tenantId/)
  })

  it('syncs dictionaries and allows tenant-scoped custom dictionaries', async () => {
    const dictionaries = new DictionaryService({ applicationId: 'app', db, snapshot })
    await dictionaries.sync()
    expect((await dictionaries.list()).some((dictionary) => dictionary.code === 'record-status')).toBe(true)

    const tenantActor = contextWithResource('system.dictionary:manage', 't1')
    const systemActor = { ...contextWithResource('system.dictionary:manage', 't1'), scope: { type: 'system' as const } } as AuthorizationContext

    await dictionaries.setItems({
      tenantId: 't1',
      namespace: 'tenant',
      code: 'priority',
      items: [{ value: 'HIGH', labelI18n: { 'en-US': 'High' } }],
      actor: tenantActor
    })
    expect((await dictionaries.list('t1')).some((dictionary) => dictionary.code === 'priority')).toBe(true)
    // Reaching the system-dictionary check requires an application-scope writer.
    await expect(
      dictionaries.setItems({ namespace: 'console', code: 'record-status', items: [], actor: systemActor })
    ).rejects.toThrow(/system dictionary/)
    await dictionaries.setItems({
      tenantId: 't1',
      namespace: 'console',
      code: 'record-status',
      items: [{ value: 'ACTIVE', labelI18n: { 'en-US': 'Active' } }],
      actor: tenantActor
    })
    expect((await dictionaries.list('t1')).filter((dictionary) => dictionary.code === 'record-status')).toHaveLength(1)
  })

  it('filters navigation by effective resources', async () => {
    const navigation = new NavigationService({ applicationId: 'app', realm: 'portal', entity: portalRealmEntities.navigation, db, snapshot })
    await navigation.sync()
    const visible = await navigation.visible(new Set(['console.home:read']))
    expect(visible.map((node) => node.code)).toEqual(['console.home'])
    const all = await navigation.visible(new Set(['console.home:read', 'iam.role:list']))
    expect(all.map((node) => node.code).sort()).toEqual(['console.admin-only', 'console.home'])
  })

  it('resolves declared navigation parents and retires removed system entries', async () => {
    const entries = [
      {
        code: 'nav.parent',
        labelKey: 'nav.parent',
        sortOrder: 1,
        owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
      },
      {
        code: 'nav.child',
        labelKey: 'nav.child',
        parentCode: 'nav.parent',
        sortOrder: 2,
        owner: { extensionId: 'comlino.console', componentId: 'console', version: '0.1.0' }
      }
    ]
    const first = new NavigationService({
      entity: portalRealmEntities.navigation,
      applicationId: 'app',
      realm: 'portal',
      db,
      snapshot: { ...snapshot, navigation: entries } as unknown as ContributionSnapshot
    })
    await first.sync()
    const initial = await first.list()
    const parent = initial.find((node) => node.code === 'nav.parent')
    const child = initial.find((node) => node.code === 'nav.child')
    expect(child?.parentId).toBe(parent?.id)
    const second = new NavigationService({
      entity: portalRealmEntities.navigation,
      applicationId: 'app',
      realm: 'portal',
      db,
      snapshot: { ...snapshot, navigation: [entries[1]] } as unknown as ContributionSnapshot
    })
    await second.sync()
    const after = await second.list()
    expect(after.find((node) => node.code === 'nav.parent')?.enabled).toBe(false)
    expect(after.find((node) => node.code === 'nav.child')?.parentId).toBeFalsy()
  })

  it('expires a cached authorization when its role binding expires', async () => {
    const start = new Date('2026-01-01T00:00:00Z')
    vi.setSystemTime(start)
    try {
      const iam = new IamService({
        applicationId: 'app',
        realm: 'portal',
        db,
        entities: portalRealmEntities.iam,
        resources: new Set(['console.home:read']),
        cacheTtlMs: 60_000
      })
      const role = await iam.createRole({ tenantId: 'timed-tenant', code: 'expiring-owner', name: 'Expiring owner' })
      await iam.setGrants(role.id, [{ resourceKey: 'console.home:read' }])
      await iam.createBinding({
        roleId: role.id,
        subjectType: 'user',
        subjectId: 'u1',
        scope: { type: 'tenant', tenantId: 'timed-tenant' },
        validUntil: new Date(start.getTime() + 1000)
      })
      const request = { context: context('timed-tenant'), resource: 'console.home:read', requiredScope: 'tenant' as const }
      await expect(iam.authorize(request)).resolves.toMatchObject({ resource: request.resource })
      vi.setSystemTime(new Date(start.getTime() + 1000))
      await expect(iam.authorize(request)).rejects.toThrow(/AUTH.FORBIDDEN/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('authorizes only active scoped bindings with an ALLOW grant', async () => {
    const iam = new IamService({
      applicationId: 'app',
      realm: 'portal',
      db,
      entities: portalRealmEntities.iam,
      resources: new Set(snapshot.resources.map(({ code }) => code)),
      membership: { findActive: async (userId, tenantId) => (userId === 'u1' && tenantId === 't1' ? { id: 'm1' } : undefined) },
      cacheTtlMs: 0
    })
    const role = await iam.createRole({ tenantId: 't1', code: 'owner', name: 'Owner' })
    await iam.setGrants(role.id, [{ resourceKey: 'console.home:read' }])
    await iam.createBinding({ roleId: role.id, subjectType: 'membership', subjectId: 'm1', scope: { type: 'tenant', tenantId: 't1' } })
    const authorization = await iam.authorize({
      context: context('t1'),
      resource: 'console.home:read',
      requiredScope: 'tenant'
    })
    expect(authorization.resource).toBe('console.home:read')
    expect(authorization.scope).toEqual({ type: 'tenant', tenantId: 't1' })
    await expect(
      iam.authorize({ context: context('t2'), resource: 'console.home:read', requiredScope: 'tenant' })
    ).rejects.toThrow(/AUTH.FORBIDDEN/)
    expect(await iam.effectiveResourceCodes({ id: 'u1', kind: 'user' }, { type: 'tenant', tenantId: 't1' })).toContain(
      'console.home:read'
    )
    const otherRole = await iam.createRole({ tenantId: 't2', code: 'other', name: 'Other' })
    expect(await iam.listRoles('t1')).toEqual([expect.objectContaining({ id: role.id })])
    await expect(iam.updateRole(otherRole.id, { name: 'Nope' }, 't1')).rejects.toThrow(/NOT_FOUND/)
    await expect(
      iam.createBinding(
        { roleId: role.id, subjectType: 'membership', subjectId: 'm2', scope: { type: 'tenant', tenantId: 't2' } },
        't1'
      )
    ).rejects.toThrow(/AUTH.FORBIDDEN/)
    const systemRole = await iam.createRole({ tenantId: 't1', code: 'system-role', name: 'System', system: true })
    await expect(iam.setGrants(systemRole.id, [], 't1')).rejects.toThrow(/system role/)
  })
})
