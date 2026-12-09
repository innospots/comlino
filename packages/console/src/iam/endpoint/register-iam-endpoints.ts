import type { ApiRegistry } from '@comlino/service'
import type { IamService } from '../service/iam.service.js'
import { registerListRoleEndpoint } from './list-role.endpoint.js'
import { registerOptionsRoleEndpoint } from './options-role.endpoint.js'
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
export function registerIamEndpoints(api: ApiRegistry, iam: IamService): void {
  registerListRoleEndpoint(api, iam)
  registerOptionsRoleEndpoint(api, iam)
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
