import type { Context } from 'cordis'
import type { DatabaseService } from '@comlino/core/database'
import type { ContributionSnapshot } from '@comlino/core/runtime'

export function getDb(ctx: Context): DatabaseService {
  return ctx.get('database') as DatabaseService
}

export function getSnapshot(ctx: Context, fallback?: ContributionSnapshot): ContributionSnapshot {
  const snapshot = fallback ?? (ctx.get('contributions') as ContributionSnapshot | undefined)
  if (!snapshot) throw new Error('Console requires a frozen contribution snapshot')
  return snapshot
}
