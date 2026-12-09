# Optional bootstrap

Put `roles.yaml` / `users.yaml` here to initialize admin roles and users at startup:

```yaml
# roles.yaml
roles:
  - roleCode: sys_admin
    roleName: System Administrator
    administrator: true
```

```yaml
# users.yaml
enabled: true
users:
  - loginName: admin
    password: replace-with-a-strong-password
    roleCodes: [sys_admin]
```

The `bootstrapAdmin()` call in `src/server/main.ts` is a no-op when these files are
absent. Existing users are never recreated and keep their current password. For
production, prefer deployment-managed secrets instead of committing passwords here.
