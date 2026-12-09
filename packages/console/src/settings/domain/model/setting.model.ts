/**
 * Resolved setting model.
 *
 * `source` records which layer supplied the effective value, so the UI can show
 * whether a value is inherited or set here.
 */
export interface SettingModel {
  key: string
  type: string
  labelKey: string
  scope: string
  value: unknown
  source: 'user' | 'tenant' | 'application' | 'definition'
  secret: boolean
}
