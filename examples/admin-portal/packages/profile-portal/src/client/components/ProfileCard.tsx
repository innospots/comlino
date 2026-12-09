import React from 'react'
import type { ReactNode } from 'react'

export interface ProfileCardProps {
  preferences?: {
    displayName?: string
    locale?: string
    timezone?: string
  }
  children?: ReactNode
}

/** Portal component: renders the current user's own preference model. */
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
