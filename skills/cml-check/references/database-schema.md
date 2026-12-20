# Database Schema Version Management

Canonical rules for Comlino's default Console/Portal database scripts under
`schemas/database/`. Extension-owned migrations are a separate mechanism covered in
[Migrations and extensions](#migrations-and-extensions).

Source of truth order: generator/tests and the actual files under `schemas/database/`,
then this specification, then `schemas/database/README.md` operational instructions.
Operational usage examples live in `schemas/database/README.md`; this file owns the rules.

## Layout and ownership

```text
schemas/database/
  latest/                          # generated fresh-install snapshot
    manifest.json
    sqlite/{ddl,dml}/
    mysql/{ddl,dml}/
    postgresql/{ddl,dml}/
  versions/
    index.json
    <YYYY-MM-DD>_<NN>-<slug>/
      manifest.json
      sqlite/upgrade.sql
      mysql/upgrade.sql
      postgresql/upgrade.sql
```

- `latest/` is the only fresh-install artifact. It is generated from current ORM entity
  metadata by `scripts/generate-db-schema.mjs`; do not hand-edit it.
- `latest/<dialect>/ddl/001_console_schema.sql` is the full schema,
  `002_framework_migration.sql` creates `cm_extension_migration`, and
  `latest/<dialect>/dml/001_console_seed.sql` is the optional sample seed.
- `versions/` is the upgrade history for existing databases. Each dated directory is an
  immutable increment, not a full snapshot.
- `versions/index.json` is the authoritative ordered summary of published versions and
  their checksums. It is maintained by the generator, not by hand.
- `packages/cli/templates/database/` must be an exact copy of `latest/` (including
  `manifest.json`). `comlino create` copies it to `database/schema/`. Dated versions are
  not copied into generated projects.

## Naming and version sequence

- Version directory name: `YYYY-MM-DD_NN-<slug>` where `NN` is a two-digit same-day
  sequence and `slug` is lowercase letters/digits/hyphens.
- `manifest.id` must equal the directory name and start with `manifest.date`; directory
  names sorted lexicographically must equal execution order.
- `schemaVersion` is an integer starting at `1` and contiguous (`1, 2, 3, ...`).
- Every version advances exactly one step: `fromSchemaVersion` is the previous
  `schemaVersion` (or `0` for the first dated version) and `toSchemaVersion` is
  `schemaVersion + 1`. Renumbering, reusing or skipping a version is forbidden.
- Every dated version must contain all three dialect files at the fixed paths
  `sqlite/upgrade.sql`, `mysql/upgrade.sql`, `postgresql/upgrade.sql`. Omitting a dialect
  is a contract violation, even when the change appears SQLite-only.

## Manifest, checksums and immutability

Each `versions/<id>/manifest.json` must declare:

- `id`, `schemaVersion`, `date`, `description`;
- `fromSchemaVersion`, `toSchemaVersion`, `breaking` (boolean);
- `files`: `{ sqlite, mysql, postgresql }` relative SQL paths;
- `checksums`: `{ sqlite, mysql, postgresql }` values formatted
  `sha256:<64 lowercase hex>` over the exact file bytes.

`latest/manifest.json` declares `schemaVersion`, `versionId`, `generatedBy`
(`scripts/generate-db-schema.mjs`), `dialects`, and `files` mapping each dialect to
relative DDL/DML path checksums. Its `schemaVersion`/`versionId` must match the last entry
of `versions/index.json`.

`versions/index.json` contains `schemaVersion`, `latestVersion`, and ordered `versions`
entries with `id`, `schemaVersion`, `date`, `fromSchemaVersion`, `toSchemaVersion`,
`breaking`, `manifest`, and `checksums`.

Immutability rules:

- A version directory merged to the shared branch or included in a release is published.
  Never edit, delete, renumber or reorder its SQL, manifest or checksums.
- Correcting a released change requires appending a new dated version that supersedes it.
- `breaking: true` is required when an upgrade removes/reinterprets columns, data or
  grants, changes authorization semantics, or requires operator action; document the
  impact and upgrade steps in `schemas/database/README.md` and release notes/changelog.
- Never “fix” a checksum mismatch by rewriting history manifests. A mismatch means the
  generator, tests and review must fail; restore the published bytes or add a new version.

## Upgrade semantics and safety

- Fresh installations apply only `schemas/database/latest/`; never apply `latest/` full
  DDL to an existing database and never apply `versions/` increments to a fresh database.
- Existing databases apply pending dated versions in `schemaVersion` order, each exactly
  once, with the matching dialect script. Stop the application, take a backup, and run as
  the migration owner account; production startup never auto-migrates schema.
- Framework dated versions are currently an independent migration-owner operation.
  `comlino db migrate` establishes the framework baseline record
  (`comlino.framework:001_console_schema`) and runs extension migrations; do not document
  or implement framework dated versions as automatically applied unless that behavior is
  implemented and tested.
- A dated version may include required data backfill/cleanup with its schema change. The
  script must be deterministic, avoid widening authorization when removing a restrictive
  predicate (fail closed), and preserve data where possible. Destructive or irreversible
  steps must be called out in `description`/README/changelog.
- Failed upgrades are inspected and repaired manually; never blindly retry a partially
  applied MySQL/PostgreSQL script. Record operational status and keep dirty/failed
  deployments out of service until resolved.
- Example seed DML stays in `latest/<dialect>/dml/001_console_seed.sql` (or application
  `database/seed/<driver>/`), must be idempotent per dialect, and must never contain
  production secrets or weak default passwords.

## Dialect parity

- All three dialects must implement the same logical change with native syntax and types:
  power-of-two string lengths, `<3-char-prefix>_<12-char Base36 Snowflake>` IDs, UTC time
  types (`datetime` SQLite, `datetime(3)` MySQL, `timestamptz` PostgreSQL), JSON mapping
  (`json`/`jsonb`), and PostgreSQL `boolean`.
- Do not copy SQLite syntax into MySQL/PostgreSQL scripts. Index names follow the
  generator's dialect length rules (MySQL 64, PostgreSQL 63) without collisions.
- Generated SQL is validated by catalog tests; real MySQL/PostgreSQL upgrade execution
  requires live-dialect tests. If not run, report they are skipped/unverified.

## Entity change workflow

When ORM entities change:

1. Update entities/metadata and any package code that depends on the schema.
2. Add a new dated version directory with three dialect `upgrade.sql` files and a
   `manifest.json` using the next contiguous `schemaVersion`.
3. Compute each dialect file's `sha256:<hex>` and place it in `manifest.checksums`.
4. Run `pnpm build` and `pnpm schema:generate`. The generator regenerates `latest/`,
   validates published version checksums and version continuity, rewrites
   `versions/index.json` and `latest/manifest.json`, and syncs
   `packages/cli/templates/database/` from `latest/`.
5. Update `schemas/database/README.md` (version table and upgrade guidance), plus any
   CHANGELOG/docs/skills references to changed paths or behavior.
6. Run `pnpm schema:test`, `pnpm typecheck`, relevant CLI/package tests and live dialect
   tests when available; run `git diff --check`.

Never commit a change that only updates one dialect, hand-edits `latest/`, edits only the
CLI template, or edits `versions/index.json` without matching manifests/files.

## Migrations and extensions

Extension/business migrations live in the owning package under
`migrations/{sqlite,mysql,postgresql}/*.sql` with shared logical ids across dialects.
They are discovered via contributions, recorded in `cm_extension_migration`, executed
under the single migration job with advisory locking, checksum-immutable and independent
from startup/`apply`; partial MySQL DDL failures become `DIRTY` and are never blindly
retried. Do not move extension migrations into `schemas/database/versions/`, and do not
place framework dated versions into package migration directories.

## Required verification and review

`tests/database-schema.test.ts` is the gate for this contract. It must keep covering:

- `latest/` SQLite DDL execution, table/session-column expectations, and seed DML
  idempotency;
- `latest/manifest.json` checksums and dialect file catalog;
- exact `latest/` ↔ `packages/cli/templates/database/` sync including `manifest.json`;
- MySQL/PostgreSQL table, index, length and naming catalogs;
- every dated version's three dialect files, manifest fields, id/date match, contiguous
  `fromSchemaVersion`/`toSchemaVersion`/`schemaVersion`, checksum match with
  `versions/index.json`, non-empty parseable SQL, and `latest` ↔ `versions/index.json`
  version agreement.

Review must reject:

- edited/deleted/reordered published versions or a checksum mismatch worked around;
- missing dialect, missing `manifest.json`/`upgrade.sql`, wrong naming/date/version
  sequence, or hand-edited `index.json`/`latest`/CLI template;
- applying `latest/` to existing databases or auto-migrating at application startup;
- upgrade SQL that broadens authorization, drops data without documented review, or uses
  another dialect's syntax;
- docs/examples that still reference removed `upgrade/` paths or claim unverified live
  dialect execution.
