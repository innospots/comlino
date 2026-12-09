# Database

Admin and Portal share one physical database. Identity tables stay separate
(`adm_*` vs `ptl_*`); business tables such as `profile_preference` are shared.

- Development: each app allows `createSchema: true`, so the first process that
  starts creates the tables it knows about. Both processes point at
  `data/application.db`.
- Production: do not enable `createSchema`. Run the migration job once against
  the shared database:

```bash
comlino db migrate
```

Package migrations live beside the package (`packages/<name>/migrations/`), are
realm-neutral, and are executed once per database, not once per realm.
