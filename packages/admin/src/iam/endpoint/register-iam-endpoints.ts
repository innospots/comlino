import type { ContributionSnapshot } from '@comlino/core/runtime'
import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '@comlino/console'
import { registerListRoleEndpoint } from './list-role.endpoint.js'
import { registerOptionsRoleEndpoint } from './options-role.endpoint.js'
import { registerReadRoleEndpoint } from './read-role.endpoint.js'
import { registerCreateRoleEndpoint } from './create-role.endpoint.js'
import { registerUpdateRoleEndpoint } from './update-role.endpoint.js'
import { registerDeleteRoleEndpoint } from './delete-role.endpoint.js'
import { registerListRoleGrantEndpoint } from './list-role-grant.endpoint.js'
import { registerReadKeysRoleGrantEndpoint } from './read-keys-role-grant.endpoint.js'
import { registerSetKeysRoleGrantEndpoint } from './set-keys-role-grant.endpoint.js'
import { registerSetRoleGrantEndpoint } from './set-role-grant.endpoint.js'
import { registerListBindingEndpoint } from './list-binding.endpoint.js'
import { registerCreateBindingEndpoint } from './create-binding.endpoint.js'
import { registerRevokeBindingEndpoint } from './revoke-binding.endpoint.js'

/** Registers every `iam` route. Components call only this aggregator. */
export function registerIamEndpoints(api: ApiRegistry, iam: IamService, resources: ContributionSnapshot['resources']): void {
  api.register({
    id: 'iam.resources.options',
    method: 'GET',
    path: '/api/iam/resources/options',
    access: { type: 'resource', resource: 'admin.iam.resource:list', scope: 'system' },
    handler: () => [...resources]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map(({ code, scope }) => ({ label: code, value: code, scope }))
  })
  api.register({
    id: 'iam.resources.catalog',
    method: 'GET',
    path: '/api/iam/resources/catalog',
    access: { type: 'resource', resource: 'admin.iam.resource:list', scope: 'system' },
    handler: () => {
      const groups = new Map<string, Array<{ code: string; scope: string }>>()
      for (const resource of resources) {
        const group = resource.code.split(':')[0] ?? resource.code
        const items = groups.get(group) ?? []
        items.push({ code: resource.code, scope: resource.scope })
        groups.set(group, items)
      }
      return [...groups.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([group, items]) => {
          const view = items.filter(({ code }) => ['read', 'list', 'view'].includes(code.split(':')[1] ?? ''))
          const operation = items.filter(({ code }) => !view.some((item) => item.code === code))
          return {
            resourceKey: group,
            resourceType: 'MODULE',
            displayName: group,
            grants: {
              viewGroups: view.length > 0
                ? [{ group: '查看权限', displayName: '查看权限', items: view.map(({ code }) => ({ resourceKey: code, grantName: code, displayName: code })) }]
                : [],
              operationGroups: operation.length > 0
                ? [{ group: '操作权限', displayName: '操作权限', items: operation.map(({ code }) => ({ resourceKey: code, grantName: code, displayName: code })) }]
                : []
            }
          }
        })
    }
  })
  registerListRoleEndpoint(api, iam)
  registerOptionsRoleEndpoint(api, iam)
  registerReadRoleEndpoint(api, iam)
  registerCreateRoleEndpoint(api, iam)
  registerUpdateRoleEndpoint(api, iam)
  registerDeleteRoleEndpoint(api, iam)
  registerListRoleGrantEndpoint(api, iam)
  registerReadKeysRoleGrantEndpoint(api, iam)
  registerSetKeysRoleGrantEndpoint(api, iam)
  registerSetRoleGrantEndpoint(api, iam)
  registerListBindingEndpoint(api, iam)
  registerCreateBindingEndpoint(api, iam)
  registerRevokeBindingEndpoint(api, iam)
}
