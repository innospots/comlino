import type { Context } from 'cordis'
import type { Realm } from '@comlino/base'

/** Framework component definition with id/targets/inject/provides/apply. */
export interface ComlinoComponentDefinition {
  /** Unique component id, used for diagnostics and ordering. */
  id: string
  version?: string
  targets?: ReadonlyArray<Realm>
  /** Service keys this component provides. */
  provides?: ReadonlyArray<string>
  /** Required service keys; Cordis resolves them and waits. */
  inject?: ReadonlyArray<string>
  config?: unknown
  /** Lower runs earlier; HTTP listeners should use a high priority. */
  priority?: number
  apply: (
    ctx: Context,
    runtime: { applicationId: string; realm: Realm; target: Realm },
    config?: unknown
  ) => void | (() => void | Promise<void>) | Promise<void | (() => void | Promise<void>)>
}
