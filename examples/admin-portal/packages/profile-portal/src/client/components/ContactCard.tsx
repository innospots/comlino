import React from 'react'
import type { ReactNode } from 'react'

export interface ContactCardProps {
  contacts?: {
    email?: string
    phone?: string
    website?: string
  }
  children?: ReactNode
}

/** Portal component: renders the current user's contact details. */
export function ContactCard({ contacts, children }: ContactCardProps) {
  return (
    <section className="profile-card">
      <h2 className="profile-card__title">联系方式</h2>
      <dl className="profile-card__meta">
        <dt>邮箱</dt>
        <dd>{contacts?.email || '-'}</dd>
        <dt>电话</dt>
        <dd>{contacts?.phone || '-'}</dd>
        <dt>网站</dt>
        <dd>{contacts?.website || '-'}</dd>
      </dl>
      {children}
    </section>
  )
}
