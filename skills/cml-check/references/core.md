# @comlino/core — Module Reference

## Purpose

`@comlino/core` is Comlino's technical infrastructure layer:

- application composition and lifecycle;
- contribution collection/freeze;
- configuration loading/validation;
- logging and request/task context;
- i18n catalogs and locale/timezone resolution;
- database/ORM, entities, scoped repositories and migrations;
- cryptography, password hashing, tokens, secrets and masking;
- cache, object storage, scheduler, bounded executor and in-process events.

It contains **no business domain**. Console, Admin, Portal and extensions compose it.

## Dependency direction

```text
base <- core <- service/console/admin/portal/extensions
```

`core` may import `@comlino/base`. It must not import Console, Admin, Portal or an extension's
business code. If a core feature needs a business concept, expose a port/contract instead.

## Public entry points

| Import | Contents |
|---|---|
| `@comlino/core` | all public exports |
| `@comlino/core/runtime` | application, bootstrap, contributions, core components, readiness, context |
| `@comlino/core/config` | config loader/schema/service |
| `@comlino/core/logging` | Pino logger, ALS context, redaction |
| `@comlino/core/i18n` | message catalogs and default messages |
| `@comlino/core/database` | ORM, entities, data/scoped/boundary repositories (`DataRepository`), entity scope metadata, migrations, database component |
| `@comlino/core/entity` | entity base classes |
| `@comlino/core/repository` | compatibility scoped repositories (`BaseRepository`, `BoundaryRepository`, tenant/workspace/project variants) |
| `@comlino/core/id` | Snowflake/Base36 IDs and prefix validation |
| `@comlino/core/scope` | re-exported Scope helpers |
| `@comlino/core/security` | crypto, passwords, tokens, secrets, masking |
| `@comlino/core/cache` | namespaced TTL cache |
| `@comlino/core/storage` | storage port and local provider |
| `@comlino/core/scheduler` | cron/interval scheduling and leases |
| `@comlino/core/events` | in-process event facade and outbox port |

## Runtime architecture

`ComlinoApplication` is the composition root for one process:

```text
config + contribution sources + component definitions + Cordis context
  -> collect contributions
  -> freeze contributions
  -> filter components by target
  -> validate provides/inject and duplicate providers
  -> topological sort
  -> start components and await async apply
  -> readiness
stop:
  ready -> draining -> dispose components in reverse order -> stopped
```

Rules:

- One application = one `applicationId + realm + target`, one Cordis context and one component graph.
- Admin and Portal are separate applications and identity domains; they do not share auth keys.
- Components declare `provides` truthfully and `inject` every service they access.
- `apply(ctx, runtime, config)` may be async and may return a cleanup function.
  `definition.config` is passed as the third argument.
- Startup is fail closed: unknown injects, duplicate ids/providers, missing services and cycles abort.
- Do not create a second dependency-injection container or register Fastify routes directly.
- Use `ctx.api.register()` (service layer) for routes; use `ctx.effect()` for timers/subscriptions.
- `comlino` context exposes the live phase; do not cache a phase string.

### Contribution rules

Contribution collection is a **start-phase, side-effect-free** step:

- resources, settings, dictionaries, modules, navigation, pages and status codes are declarations;
- entities and migrations are discovered/filtered by target;
- duplicate declarations fail unless the contribution explicitly uses `override` where supported;
- source targets must narrow resource/setting/dictionary/module visibility;
- do not connect to a database, open sockets or start timers during collection.

## Configuration

`loadApplicationConfig()` performs:

```text
base YAML -> profile overlay -> ${ENV} interpolation -> env overrides
          -> JSON Schema validation -> production guards -> deep freeze
```

- Missing environment variables are hard errors.
- Plaintext secret values are rejected; use `${ENV_VAR}` or a secret reference.
- SQLite is rejected for `test` and `prod`.
- Production requires Secure cookies and rejects HMR.
- `security.cookie.names` optionally overrides the five framework cookie names; omitted
  keys use defaults and resolved names must be distinct valid cookie tokens.
- `security.otp` is optional: `enabled` (default false, gates registration/contact-binding
  verification; password reset always requires a code), `ttlSeconds` 60–3600,
  `resendIntervalSeconds` 0–600, `maxAttempts` 1–20. TS schema and
  `schemas/config/application.schema.json` mirror each other.
- `credentials: true` plus wildcard CORS origins is rejected.
- `ConfigService.dataDir` must reflect the loader's resolved data directory;
  `core.storage` uses it.
- `application.timezone` feeds I18n/HTTP context; do not silently default to UTC when config exists.
- Configured security supports only the `environment` key provider through the standard
  security component; external Vault/KMS providers are out of scope.

## Database and persistence

One process owns one MikroORM instance. Request/task work gets a forked EntityManager.

- `DatabaseService` owns `withEntityManager()` and REQUIRED transactions.
- Nested transactions join the outer transaction; mark rollback-only explicitly when needed.
- Request-level data-domain access uses `db.repository(entity, verifiedDataScope, options)`.
  The scope must be a branded `VerifiedDataScope` issued by `ScopeAccessHandler`; global
  entities use `db.globalRepository(entity, options)` and receive no tenant conditions.
- Scope conditions and scope-field names derive from entity inheritance:
  `TenantEntity` → `tenantId`; `WorkspaceEntity` → `tenantId + workspaceId`;
  `ProjectEntity` all three; other bases are global. `ApplicationScopedEntity` adds
  `applicationId` only when present. Explicit field mappings may rename columns, not
  change the level; mismatches fail startup (`entityScopeOf()` / startup catalog validation).
- `db.repository()` filters every query and write by the verified data scope; caller filters
  are ANDed. Scope fields are server-assigned on create and protected from overwrite;
  global entities with scope-like columns (tenant directory, IAM bindings, audit) keep
  global semantics and filter explicitly.
- System/startup services and cross-tenant jobs use explicit boundary/global repositories
  with declared actor/scope; request handlers must not open system access. Explicit
  bypass goes through `db.runAsSystem({ reason, actor }, fn)`, requires a non-empty reason
  and emits a `SCOPE_SYSTEM_ACCESS` audit event.
- Legacy `BaseRepository`/`TenantRepository`/`WorkspaceRepository`/`ProjectRepository`
  remain for AuthorizationContext callers and derive scope fields from inheritance;
  request-level Console domain repositories use `DataRepository`. Services/endpoints must
  not access raw `db.em()`/`db.raw`; repository implementations may use `withEntityManager`
  internally while enforcing scope, row predicate and caller filters.
- A repository update uses an explicit `updatableFields` whitelist and protected fields.
- `expectedVersion` requires a version field; do not silently ignore it.
- Soft-deleted rows are excluded unless `includeDeleted` is explicitly used.
- Entities extend the narrowest base: `TenantEntity`, `WorkspaceEntity`, `ProjectEntity`,
  `AuditableEntity`, `SoftDeletableEntity`, `VersionedEntity`.
- `BaseEntity` has timestamps but no universal primary key. Each concrete entity declares
  its key and a 3-character `static idPrefix()`.
- Primary/foreign-key columns use `FIELD_LENGTH.id = 32`; generated IDs are 16 chars.
- All declared string lengths must be powers of two. `createOrm()` fails startup otherwise.
- `dedupeEntities()` must not silently merge different classes with the same name.

### IDs

```ts
@Entity({ tableName: 'crm_customer' })
export class CustomerEntity extends TenantEntity {
  @PrimaryKey({ type: 'string', length: FIELD_LENGTH.id })
  customerId: string = createEntityId(this.constructor as unknown as { idPrefix(): string; name?: string })

  static override idPrefix(): string {
    return 'cus'
  }
}
```

- Format: `<3-char-prefix>_<12-char Base36 Snowflake>`.
- Snowflake: timestamp + datacenter + worker + sequence.
- Node uniqueness must be configured in production with `COMLINO_NODE_ID` or
  `COMLINO_DATACENTER_ID` + `COMLINO_WORKER_ID`.
- IDs are time-bucket ordered; no global cross-process strict sequence guarantee.

### Migrations

- Default Console/Portal framework scripts follow
  [database schema version management](database-schema.md): generated
  `schemas/database/latest/` for fresh installs and append-only dated
  `schemas/database/versions/` upgrades for existing databases.
- Extension SQL lives under `migrations/{sqlite,mysql,postgresql}/`; it is separate from
  framework dated versions and collected through contributions.
- Logical migration ids are shared across dialects; files are checksum-immutable.
- Migration execution is a separate job; startup does not run DDL.
- Acquire the migration lock before inspecting/creating history or running files.
- MySQL DDL can be non-transactional; partial failures become `DIRTY` and are never blindly retried.
- PostgreSQL dollar-quoted bodies must survive SQL splitting.
- SQLite file databases use a local lock file; stale locks from a dead local process may be
  cleaned up using hostname + pid.

## Security

- AES-256-GCM AAD is bound to application, realm, tenant, record, purpose and field.
- Key envelopes carry `keyId`/`keyVersion`; old versions remain decryptable through a key provider.
- `CryptoService.digest()` is versioned; `verifyDigest()` can validate old keyed digests during rotation.
- `TokenService` accepts previous signing/digest keys for a bounded rotation window.
- `SecretService` never exposes a generic plaintext read:
  - store/rotate/use/delete require matching scope and purpose;
  - `use()` decrypts only inside a callback and wipes the buffer;
  - metadata requires scope/purpose authorization;
  - custom `field` and `recordId` are AAD-bound and persisted;
  - audit failures must not leak plaintext.
- Passwords use Argon2id; never log hashes/passwords.
- `ctx.secrets` is an alias for `ctx.security.secrets`.
- Masking is presentation defense, not authorization. Secret-shaped keys are omitted by default.

## Storage

- Object keys are framework-generated; reject absolute paths, traversal, backslashes and NUL.
- Writes are atomic: temp file + rename.
- Reject symlinks in the target path and re-check parent real paths before final rename.
- Reads reject symlinked/non-regular files.
- Range reads reject empty objects; digest/size metadata comes from the local provider.

## Scheduler and executor

- `everyMs` uses a native millisecond timer; do not round it to whole seconds.
- `cron` uses Croner with timezone and `protect`.
- `singleFlight` prevents overlapping runs; optional lease provides cross-node exclusion.
- `stop()` aborts active runs and waits with a bounded timeout.
- Handlers receive explicit `actor`, `scope`, `deadline`, `signal` and `executionId`.
- `Executor` is bounded concurrency, not a persistent workflow engine.

## Development workflow

### Add a core service/component

1. Define the service/port under the owning module.
2. Register it through a `ComlinoComponentDefinition`.
3. Declare `provides` and every `inject`.
4. Add cleanup for timers/subscriptions/connections.
5. Add the Context type augmentation if the service is a public context key.
6. Add tests for start/stop, missing inject and failure cleanup.

### Add an entity/repository

1. Choose the narrowest entity base; its inheritance determines the data-scope level.
2. Declare the business primary key and `static idPrefix()`; use power-of-two lengths.
3. For request-level data use `db.repository()` with a `VerifiedDataScope` (or
   `db.globalRepository()` for global tables) and declare the scope/resource in the
   endpoint. Never pass a hand-built scope object as verified.
4. Configure create/update field whitelists, soft delete/version and allowed sorts.
5. Test cross-tenant/non-member isolation, scope-field protection, predicate filtering,
   optimistic locking and soft delete.

### Add a migration

1. Add directories for each supported dialect.
2. Use a new immutable logical id.
3. Test both apply and checksum drift.
4. Test the real dialect in CI when changing lock/SQL behavior.

## Review checklist

- [ ] No business-domain imports or logic.
- [ ] Components declare truthful `provides`/`inject` and clean up effects.
- [ ] Config is validated and production guards are not bypassed.
- [ ] Scoped queries use entity-inheritance-driven data scope; no `db.em()`/`db.raw`
      in business code and no empty-boundary query for tenant data.
- [ ] Explicit system access carries a reason/actor and emits audit; global entities use
      `globalRepository` and explicit filters.
- [ ] Field whitelists/protected fields are enforced on update/create; scope fields are
      server-assigned.
- [ ] Entity IDs/lengths follow the Snowflake and power-of-two rules.
- [ ] Migrations are not run at startup and history is immutable.
- [ ] Secrets/keys/tokens fail closed; no plaintext leaks.
- [ ] Storage paths are safe; scheduler timers are cleared.
- [ ] Tests cover failure paths, not just happy paths.

## Commands

```bash
pnpm vitest run packages/core/test
pnpm typecheck
pnpm build
pnpm schema:test
pnpm lint:arch
```

Live dialect tests are opt-in:

```bash
COMLINO_TEST_MYSQL_URL=... COMLINO_TEST_POSTGRES_URL=... pnpm test
```

## Common mistakes

- Registering a service that is not declared in `provides`.
- Dropping the tenant filter from a global table by mistake, or passing a hand-built scope
  object to `db.repository()`.
- Reading/writing tenant data through `boundaryRepository(entity, {})` or raw ORM access.
- Using `System`/`Platform` scope as if it were a tenant boundary.
- Adding a scope column mismatch instead of fixing the entity base or explicit field map.
- Adding a migration and also calling `schema.update()` in production.
- Storing secrets in cache/logs/plain config.
- Adding a timer without binding it to component disposal.
- Treating an ORM entity ID as a public DTO contract.
