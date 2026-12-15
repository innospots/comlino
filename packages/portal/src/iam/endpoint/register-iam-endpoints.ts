import type { ContributionSnapshot, ResourceCatalogDeclaration } from '@comlino/core/runtime'
import type { ApiRegistry } from '@comlino/service'
import { buildResourceCatalog, type IamService } from '@comlino/console'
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
export function registerIamEndpoints(
  api: ApiRegistry,
  iam: IamService,
  resources: ContributionSnapshot['resources'],
  declarations: ReadonlyArray<ResourceCatalogDeclaration> = []
): void {
  api.register({
    id: 'iam.resources.options',
    method: 'GET',
    path: '/api/iam/resources/options',
    access: { type: 'resource', resource: 'iam.resource:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: () => [...resources]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map(({ code, scope }) => ({ label: code, value: code, scope }))
  })
  api.register({
    id: 'iam.resources.catalog',
    method: 'GET',
    path: '/api/iam/resources/catalog',
    access: { type: 'resource', resource: 'iam.resource:list', scope: 'tenant' },
    dataScope: { require: 'tenant' },
    handler: (request) => buildResourceCatalog({
      resources,
      declarations,
      locale: request.context.locale
    })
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
