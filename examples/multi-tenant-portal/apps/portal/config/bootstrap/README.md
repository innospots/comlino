# Optional bootstrap

Optional `roles.yaml` / `users.yaml` files are applied at startup by
`bootstrapPortal(ctx, { root, tenantMode: 'multi' })`.

Multi-tenant users can be bootstrapped, but roles are tenant-scoped and require a
tenant. Create/join a tenant first, then add role bindings through the IAM API or a
tenant-specific bootstrap flow. No files here means no initialization.
