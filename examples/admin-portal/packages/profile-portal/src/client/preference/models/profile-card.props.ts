import type { ReactNode } from 'react'
import type { PreferenceView } from './preference-view.js'

/** Props accepted by the portal profile card. */
export interface ProfileCardProps {
  preferences?: PreferenceView
  children?: ReactNode
}
