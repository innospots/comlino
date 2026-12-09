/**
 * Domain request: the shape a preference update accepts before any HTTP
 * adapter maps it. Portal and admin adapters own their transport schemas.
 */
export interface PreferenceRequest {
  displayName?: unknown
  locale?: unknown
  timezone?: unknown
}
