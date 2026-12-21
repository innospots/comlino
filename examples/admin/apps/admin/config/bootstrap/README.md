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

`bootstrapAdmin()` creates new Admin users with `requirePasswordChange: true` by
default: their first login is restricted to the password-change page and they must sign in
again with the new password. Set `requirePasswordChange: false` on a user only for
controlled automation or tests. Existing users are never recreated and keep their current
password and flag. `POST /api/iam/users/:id/reset-password` resets another Admin user with
a one-time temporary password valid for 7 days. For production, prefer deployment-managed
secrets instead of committing passwords here.
