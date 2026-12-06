import { describe, expect, it } from 'vitest'
import {
  OrganizationEntity,
  OrganizationMemberEntity,
  ProjectEntity,
  TenantProfileEntity,
  WorkspaceEntity
} from '@comlino/console'
import { createPortalPreset } from '@comlino/portal'

function componentIds(profile: 'saas' | 'single' | 'personal' | 'custom') {
  return createPortalPreset({ applicationId: 'test-app', listen: false, profile }).components.map((component) => component.id)
}

describe('Portal capability profiles', () => {
  it('uses the full compatibility profile when no profile is supplied', () => {
    const preset = createPortalPreset({ applicationId: 'test-app', listen: false })
    const ids = preset.components.map((component) => component.id)
    expect(ids).toEqual(expect.arrayContaining(['console.organizations', 'console.workspaces', 'console.projects']))
    expect(ids).not.toContain('console.tenant-profile')
    expect(preset.entities).toEqual(expect.arrayContaining([OrganizationEntity, WorkspaceEntity, ProjectEntity]))
    expect(preset.entities).not.toContain(TenantProfileEntity)
  })

  it('mounts only the modules enabled by the personal profile', () => {
    const preset = createPortalPreset({ applicationId: 'test-app', listen: false, profile: 'personal' })
    const ids = preset.components.map((component) => component.id)
    expect(ids).toContain('console.tenant-profile')
    expect(ids).not.toContain('console.organizations')
    expect(ids).not.toContain('console.workspaces')
    expect(ids).not.toContain('console.projects')
    expect(preset.entities).toContain(TenantProfileEntity)
    expect(preset.entities).not.toContain(OrganizationEntity)
    expect(preset.entities).not.toContain(WorkspaceEntity)
    expect(preset.entities).not.toContain(ProjectEntity)
  })

  it('supports single-team and SaaS profiles independently', () => {
    const single = componentIds('single')
    expect(single).toContain('console.workspaces')
    expect(single).not.toContain('console.projects')
    expect(single).not.toContain('console.organizations')

    const saas = componentIds('saas')
    expect(saas).toContain('console.workspaces')
    expect(saas).toContain('console.projects')
    expect(saas).toContain('console.tenant-profile')
    expect(saas).not.toContain('console.organizations')
  })

  it('keeps custom capability defaults minimal', () => {
    const preset = createPortalPreset({
      applicationId: 'test-app',
      listen: false,
      profile: 'custom',
      capabilities: { workspace: true }
    })
    const ids = preset.components.map((component) => component.id)
    expect(ids).toContain('console.workspaces')
    expect(ids).not.toContain('console.organizations')
    expect(ids).not.toContain('console.projects')
    expect(ids).not.toContain('console.tenant-profile')
  })

  it('allows custom capability overrides', () => {
    const preset = createPortalPreset({
      applicationId: 'test-app',
      listen: false,
      profile: 'custom',
      capabilities: {
        tenantMode: 'single',
        tenantProfile: true,
        organization: false,
        workspace: true,
        project: true
      }
    })
    const ids = preset.components.map((component) => component.id)
    expect(ids).toContain('console.tenant-profile')
    expect(ids).toContain('console.workspaces')
    expect(ids).toContain('console.projects')
    expect(preset.entities).not.toContain(OrganizationMemberEntity)
  })
})
