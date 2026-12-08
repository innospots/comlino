import type { ReactNode } from 'react'

/**
 * Custom DSL component provided by this module.
 *
 * Registered through `module/client.ts` -> `extensions.components`, so a page can
 * reference it by name (`type: ProfileCard`). Props arrive from the page DSL
 * after expression evaluation, so `preferences` may be undefined while loading.
 */
export interface ProfileCardProps {
  preferences?: {
    displayName?: string
    locale?: string
    timezone?: string
  }
  children?: ReactNode
}

export function ProfileCard({ preferences, children }: ProfileCardProps) {
  return (
    <section className="profile-card">
      <h2 className="profile-card__title">{preferences?.displayName ?? '未命名用户'}</h2>
      <dl className="profile-card__meta">
        <dt>语言</dt>
        <dd>{preferences?.locale ?? '-'}</dd>
        <dt>时区</dt>
        <dd>{preferences?.timezone ?? '-'}</dd>
      </dl>
      {children}
    </section>
  )
}
