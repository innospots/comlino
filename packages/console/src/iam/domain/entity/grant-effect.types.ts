/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

/** Grant effect; explicit DENY wins. */
export type GrantEffect = 'ALLOW' | 'DENY'
