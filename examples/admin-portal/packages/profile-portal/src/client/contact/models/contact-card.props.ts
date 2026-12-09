import type { ReactNode } from 'react'
import type { ContactView } from './contact-view.js'

/** Props accepted by the portal contact card. */
export interface ContactCardProps {
  contacts?: ContactView
  children?: ReactNode
}
