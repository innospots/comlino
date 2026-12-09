/**
 * IAM persistence entities.
 *
 * Realm-specific roles and bindings plus shared grants and data policies. Grants
 * are explicit ALLOW/DENY records; bindings carry scope and validity.
 */

/** Role binding lifecycle status. */
export type BindingStatus = 'ACTIVE' | 'REVOKED'
