import type { IamService } from '../../iam/service/iam.service.js'
import type { ApiRegistry } from '@comlino/service'
import type { NavigationService } from '../service/navigation.service.js'
import { registerListNavigationEndpoint } from './list-navigation.endpoint.js'
import { registerUpdateNavigationEndpoint } from './update-navigation.endpoint.js'

/** Registers every `navigation` route. Components call only this aggregator. */
export function registerNavigationEndpoints(api: ApiRegistry, navigation: NavigationService, iam: IamService): void {
  registerListNavigationEndpoint(api, navigation, iam)
  registerUpdateNavigationEndpoint(api, navigation)
}
