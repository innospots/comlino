import type { AuthorizationContext, RequestContext } from '@comlino/base'
import type { RouteDefinition } from '../api/index.js'

export interface RequestState {
  requestId: string
  traceId: string
  startedAt: number
  route?: RouteDefinition
  context?: RequestContext
  authorization?: AuthorizationContext
}

declare module 'fastify' {
  interface FastifyRequest {
    comlino?: RequestState
  }
}
