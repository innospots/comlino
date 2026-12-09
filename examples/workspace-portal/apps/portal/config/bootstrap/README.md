# Optional bootstrap

Optional `roles.yaml` / `users.yaml` are applied by `bootstrapPortal()` with
`tenantMode: 'single'` and the example's fixed tenant. Users are provisioned into
that tenant; declared roles are created and bound inside it. No files means no
initialization.
