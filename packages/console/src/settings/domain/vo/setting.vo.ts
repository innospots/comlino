/** Setting transport view; identical to the model because nothing is withheld. */
export interface SettingVo {
  key: string
  type: string
  labelKey: string
  scope: string
  value: unknown
  source: 'user' | 'tenant' | 'application' | 'definition'
  secret: boolean
}
