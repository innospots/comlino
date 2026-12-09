import React from 'react'
import type { ContactCardProps } from '../models/contact-card.props.js'

/** Portal component: renders the current user's contact details. */
export function ContactCard({ contacts, children }: ContactCardProps) {
  return (
    <section className="contact-card">
      <h2 className="contact-card__title">联系方式</h2>
      <dl className="contact-card__meta">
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
