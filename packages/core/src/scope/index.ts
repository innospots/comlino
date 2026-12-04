/**
 * Scope helpers exposed by Core.
 *
 * Scope semantics live in Base so browser/SDK code can share them without
 * loading Node, ORM or Cordis. Core re-exports the public helpers here for
 * components that already depend on Core, while persistence-specific filters
 * remain in `@comlino/core/repository`.
 */
export {
  SCOPE_TYPES,
  describeScope,
  parseScope,
  projectIdOf,
  sameTenant,
  scopeContains,
  scopeDepth,
  scopeKey,
  tenantIdOf,
  workspaceIdOf
} from '@comlino/base'
export type { Scope, ScopeType } from '@comlino/base'
