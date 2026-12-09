import { Context } from 'cordis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AUTHORIZATION_CONTEXT_BRAND, type AuthorizationContext } from '@comlino/base'
import { createOrm, DatabaseService, type Orm } from '@comlino/core/database'
import {
  OrganizationRepository,
  OrganizationService,
  ProjectRepository,
  ProjectService,
  TenantService,
  WorkspaceRepository,
  WorkspaceService,
  consoleEntities
} from '@comlino/console'

/**
 * Scope enforcement for the repository-backed domains.
 *
 * These assert the negative cases, which is the whole reason the services were
 * moved onto `TenantRepository`/`WorkspaceRepository`: a service that received a
 * bare tenant id could be asked for any tenant. Here the boundary is applied by
 * the repository, so each of these must fail even though the caller passes a
 * well-formed id.
 */

let orm: Orm
let db: DatabaseService
let tenants: TenantService

beforeAll(async () => {
  orm = await createOrm({
    database: {
      driver: 'sqlite',
      connection: { filename: ':memory:' },
      options: { journalMode: 'DELETE', busyTimeoutMs: 0 }
    },
    entities: consoleEntities('portal', { tenantProfile: true }) as never,
    memory: true
  })
  db = new DatabaseService(new Context(), orm)
  await db.createSchema()
  tenants = new TenantService({ applicationId: 'app', db })
})

afterAll(async () => {
  await orm.close(true)
})

/** Branded context; a repository rejects anything whose resource differs. */
function contextFor(
  resource: string,
  scope: AuthorizationContext['scope'],
  principalId = 'u1'
): AuthorizationContext {
  return {
    applicationId: 'app',
    realm: 'portal',
    requestId: 'req',
    traceId: 'trace',
    principal: { id: principalId, kind: 'user' },
    scope,
    locale: 'en-US',
    timezone: 'UTC',
    resource,
    policyVersion: '1',
    rowPredicate: { op: 'and', children: [] },
    fields: {},
    [AUTHORIZATION_CONTEXT_BRAND]: true
  } as AuthorizationContext
}

/** Two tenants, so every isolation assertion has a real counterpart. */
async function twoTenants(): Promise<{ a: string; b: string }> {
  const a = await tenants.create({ name: 'Tenant A', code: `a-${Date.now()}`, ownerUserId: 'u-a' })
  const b = await tenants.create({ name: 'Tenant B', code: `b-${Date.now()}`, ownerUserId: 'u-b' })
  return { a: a.id, b: b.id }
}

describe('workspace repository scope', () => {
  it('never returns another tenant rows', async () => {
    const { a, b } = await twoTenants()
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    const listA = contextFor('workspace.workspace:list', { type: 'tenant', tenantId: a })
    const createA = contextFor('workspace.workspace:create', { type: 'tenant', tenantId: a })
    const listB = contextFor('workspace.workspace:list', { type: 'tenant', tenantId: b })

    await workspaces.create(createA, { code: 'only-a', name: 'Only A' })

    expect((await workspaces.list(listA)).map((row) => row.code)).toEqual(['only-a'])
    // Same code, different tenant: the row must not leak across the boundary.
    expect(await workspaces.list(listB)).toEqual([])
    // The unique constraint is per tenant, so the other tenant may reuse the code.
    const createB = contextFor('workspace.workspace:create', { type: 'tenant', tenantId: b })
    await expect(workspaces.create(createB, { code: 'only-a', name: 'Only A' })).resolves.toMatchObject({
      code: 'only-a'
    })
  })

  it('rejects a context whose resource does not match the operation', async () => {
    const { a } = await twoTenants()
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    // A list grant must not be usable to create.
    const listContext = contextFor('workspace.workspace:list', { type: 'tenant', tenantId: a })
    await expect(workspaces.create(listContext, { code: 'sneaky', name: 'Sneaky' })).rejects.toThrow(/FORBIDDEN/)
  })

  it('validates code and name before touching the database', async () => {
    const { a } = await twoTenants()
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    const createContext = contextFor('workspace.workspace:create', { type: 'tenant', tenantId: a })
    // ValidationError renders as `<field>: <message>`, so assert on the detail.
    await expect(workspaces.create(createContext, { code: 'bad code!', name: 'x' })).rejects.toThrow(
      /code: invalid code/
    )
    await expect(workspaces.create(createContext, { code: 'ok-code', name: '   ' })).rejects.toThrow(
      /name: name is required/
    )
  })

  it('requires a tenant scope at all', async () => {
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    // A system-scope context has no tenantId, so the mandatory boundary cannot be
    // built and the repository must fail closed rather than query unscoped.
    const systemContext = contextFor('workspace.workspace:list', { type: 'system' })
    await expect(workspaces.list(systemContext)).rejects.toThrow(/FORBIDDEN|tenant/)
  })
})

describe('project repository scope', () => {
  it('isolates projects by tenant and by workspace', async () => {
    const { a, b } = await twoTenants()
    const workspaces = new WorkspaceService(new WorkspaceRepository(db))
    const createWorkspaceA = contextFor('workspace.workspace:create', { type: 'tenant', tenantId: a })
    const first = await workspaces.create(createWorkspaceA, { code: 'ws-1', name: 'WS 1' })
    const second = await workspaces.create(createWorkspaceA, { code: 'ws-2', name: 'WS 2' })

    const projects = new ProjectService(new ProjectRepository(db))
    const createIn1 = contextFor('project.project:create', {
      type: 'workspace',
      tenantId: a,
      workspaceId: first.id
    })
    await projects.create(createIn1, { code: 'p-1', name: 'P 1' })

    // Same tenant, different workspace: invisible.
    const listIn2 = contextFor('project.project:list', {
      type: 'workspace',
      tenantId: a,
      workspaceId: second.id
    })
    expect(await projects.list(listIn2)).toEqual([])

    // Different tenant entirely: also invisible.
    const listInOtherTenant = contextFor('project.project:list', {
      type: 'workspace',
      tenantId: b,
      workspaceId: first.id
    })
    expect(await projects.list(listInOtherTenant)).toEqual([])

    const listIn1 = contextFor('project.project:list', {
      type: 'workspace',
      tenantId: a,
      workspaceId: first.id
    })
    expect((await projects.list(listIn1)).map((row) => row.code)).toEqual(['p-1'])
  })

  it('refuses to create under a workspace that does not exist in the tenant', async () => {
    const { a } = await twoTenants()
    const projects = new ProjectService(new ProjectRepository(db))
    const bogus = contextFor('project.project:create', {
      type: 'workspace',
      tenantId: a,
      workspaceId: 'wsp_missing'
    })
    await expect(projects.create(bogus, { code: 'p-x', name: 'P X' })).rejects.toThrow(/NOT_FOUND/)
  })
})

describe('organization repository scope', () => {
  const memberPort = {
    isActiveTenantMember: async (userId: string, tenantId: string) =>
      (await tenants.findActiveMembership(userId, tenantId)) !== undefined
  }

  it('keeps trees separate per tenant and reports duplicate codes as conflicts', async () => {
    const { a, b } = await twoTenants()
    const organizations = new OrganizationService(new OrganizationRepository(db), memberPort)
    const listA = contextFor('organization.organization:list', { type: 'tenant', tenantId: a })
    const createA = contextFor('organization.organization:create', { type: 'tenant', tenantId: a })
    const listB = contextFor('organization.organization:list', { type: 'tenant', tenantId: b })

    const root = await organizations.create(createA, { code: 'root', name: 'Root' })
    await organizations.create(createA, { code: 'child', name: 'Child', parentId: root.id })

    await expect(
      organizations.create(createA, { code: 'child', name: 'Duplicate', parentId: root.id })
    ).rejects.toThrow(/CONFLICT/)

    expect((await organizations.list(listA)).map((row) => row.code).sort()).toEqual(['child', 'root'])
    expect(await organizations.list(listB)).toEqual([])
  })

  it('rejects a parent that does not exist in the tenant', async () => {
    const { a } = await twoTenants()
    const organizations = new OrganizationService(new OrganizationRepository(db), memberPort)
    const createA = contextFor('organization.organization:create', { type: 'tenant', tenantId: a })
    await expect(
      organizations.create(createA, { code: 'orphan', name: 'Orphan', parentId: 'org_missing' })
    ).rejects.toThrow(/NOT_FOUND/)
  })

  it('only adds members who belong to the tenant, and lists them back', async () => {
    const { a } = await twoTenants()
    const organizations = new OrganizationService(new OrganizationRepository(db), memberPort)
    const createA = contextFor('organization.organization:create', { type: 'tenant', tenantId: a })
    const memberA = contextFor('organization.member:add', { type: 'tenant', tenantId: a })
    const listA = contextFor('organization.organization:list', { type: 'tenant', tenantId: a })

    const node = await organizations.create(createA, { code: 'dept', name: 'Department' })

    // The tenant owner is a member; an unknown id is not.
    const owner = (await tenants.list({ includeDisabled: true })).find((row) => row.id === a)
    expect(owner).toBeDefined()
    const ownerUserId = (
      await db.withEntityManager((em) =>
        em.findOne('MembershipEntity' as never, { tenantId: a, status: 'ACTIVE' } as never)
      )
    ) as unknown as { userId: string }

    await organizations.addMember(memberA, { organizationId: node.id, userId: ownerUserId.userId })
    expect(await organizations.members(listA, node.id)).toEqual([
      { userId: ownerUserId.userId, status: 'ACTIVE' }
    ])

    await expect(
      organizations.addMember(memberA, { organizationId: node.id, userId: 'stranger' })
    ).rejects.toThrow(/NOT_FOUND/)

    // Node existence is checked under the member resource, so a list-only context
    // cannot be used to write a member.
    await expect(
      organizations.addMember(listA, { organizationId: node.id, userId: ownerUserId.userId })
    ).rejects.toThrow(/FORBIDDEN/)
  })

  it('builds a nested tree from the flat list', async () => {
    const { a } = await twoTenants()
    const organizations = new OrganizationService(new OrganizationRepository(db), memberPort)
    const createA = contextFor('organization.organization:create', { type: 'tenant', tenantId: a })
    const listA = contextFor('organization.organization:list', { type: 'tenant', tenantId: a })

    const root = await organizations.create(createA, { code: 'root2', name: 'Root' })
    const child = await organizations.create(createA, { code: 'child2', name: 'Child', parentId: root.id })

    const tree = await organizations.tree(listA)
    expect(tree).toHaveLength(1)
    expect(tree[0]?.value.id).toBe(root.id)
    expect(tree[0]?.children[0]?.value.id).toBe(child.id)
  })
})
