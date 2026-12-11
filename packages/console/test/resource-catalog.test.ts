import { describe, expect, it } from 'vitest'
import { buildResourceCatalog } from '../src/iam/resource-catalog.js'

describe('resource catalog', () => {
  it('groups fallback resources by domain and object with localized names', () => {
    const catalog = buildResourceCatalog({
      resources: [
        { code: 'admin.iam.role:list' },
        { code: 'admin.iam.role:read' },
        { code: 'admin.iam.role:create' }
      ],
      locale: 'zh-CN'
    })

    const domain = catalog.find((node) => node.resourceKey === 'domain:admin.iam')
    expect(domain?.displayName).toBe('身份与权限')
    const role = domain?.children?.find((node) => node.resourceKey === 'admin.iam.role')
    expect(role?.displayName).toBe('角色')
    expect(role?.grants.viewGroups[0]?.items.map((item) => item.displayName)).toEqual([
      '角色列表',
      '查看角色'
    ])
    expect(role?.grants.operationGroups[0]?.items.map((item) => item.displayName)).toEqual([
      '新建角色'
    ])
  })

  it('uses plugin declarations for names and keeps undeclared resources as fallback', () => {
    const catalog = buildResourceCatalog({
      resources: [
        { code: 'example.profile.preference:read' },
        { code: 'example.profile.preference:update' },
        { code: 'admin.iam.role:list' }
      ],
      locale: 'en-US',
      declarations: [
        {
          apiVersion: 'comlino.resources/v1',
          kind: 'ResourceCatalog',
          metadata: {
            pluginId: 'example.profile.portal',
            version: '0.1.0',
            displayName: { 'en-US': 'Profile' }
          },
          domains: [
            {
              key: 'profile',
              displayName: { 'en-US': 'Profile' },
              modules: [
                {
                  key: 'preference',
                  displayName: { 'en-US': 'Preference' },
                  resources: [
                    { code: 'example.profile.preference:read', displayName: { 'en-US': 'View preference' }, group: 'view' },
                    { code: 'example.profile.preference:update', displayName: { 'en-US': 'Update preference' }, group: 'operation' }
                  ]
                }
              ]
            }
          ]
        }
      ]
    })

    const plugin = catalog.find((node) => node.resourceKey === 'plugin:example.profile.portal')
    expect(plugin?.displayName).toBe('Profile')
    const domain = plugin?.children?.[0]
    expect(domain?.displayName).toBe('Profile')
    const preference = domain?.children?.[0]
    expect(preference?.displayName).toBe('Preference')
    expect(preference?.grants.viewGroups[0]?.items[0]?.displayName).toBe('View preference')
    // The built-in resource is not swallowed by the explicit declaration.
    expect(catalog.some((node) => node.resourceKey === 'domain:admin.iam')).toBe(true)
  })
})
