# @comlino/extensions — Module Reference

## Purpose

`@comlino/extensions` makes business capabilities installable without modifying the
application main project. It owns the deployment lifecycle around a compiled package:

```text
manifest
  -> validate
  -> artifact store (immutable contents + digest)
  -> desired state (extensions.yaml)
  -> plan (read-only change preview)
  -> apply (approved lock)
  -> migration job
  -> restart
  -> contribution + component loading
  -> activation/readiness
```

It does not hot-load code, run business HTTP handlers or implement a sandbox.

An installable fullstack package is described by four synchronized files:
`extension.yaml`, `package.json`, `pactor.module.json` and `resource-catalog.yaml`.
Their required fields, effects, schema locations and cross-file checks are in
[docs/extension-package.md](../../../docs/extension-package.md). Inspect a source
directory with `comlino extension explain <dir>`.

Schema sources: `schemas/config/extension.schema.json` and
`schemas/config/resource-declaration.schema.json`; runtime mirrors live in
`packages/extensions/src/manifest/*.schema.ts` and must stay identical.
`pactor.module.json` is validated by Pactor's `pactor module build`, not by a
Comlino-owned schema.

## Four layers

| Layer | Meaning |
|---|---|
| Manifest | identity, version, targets, compatibility, dependencies, entry points |
| Contribution | pure startup declarations: resources, settings, dictionaries, modules, pages, migrations |
| Component | in-process Cordis component that registers APIs/tasks/services |
| Module | Pactor-native frontend module; separate from backend contribution |

Migrations are a separate database line and run in their own job.

### Resource catalog declaration

An extension may ship `resource-catalog.yaml` at its artifact root. The file is
validated against `schemas/config/resource-declaration.schema.json` at startup and
contributes the resource catalog metadata used by the role-permission UI:

- `metadata.catalogId` / `version` identify the declaring catalog owner;
- domains group functional areas;
- modules name the functional objects inside a domain;
- resources map existing `<extension>.<entity>:<action>` codes to localized
  display names and `view` / `operation` groups.

The declaration does not grant permissions by itself. Every referenced resource
code must already be declared through `registrar.resources(...)`, and unknown or
duplicate catalog entries fail startup.

## Multi-package domains

A fullstack domain may ship as separate artifacts:

```text
<domain>-core      # entities, DB, services, migrations; targets admin+portal
<domain>-portal    # portal endpoints/pages/client; dependency on core
<domain>-admin     # admin endpoints/pages/client; dependency on core
```

Portal/admin packages must not import each other. Each package has its own manifest,
frontend module and lock entry. The core package is shared by both targets.

## Manifest contract

`extension.yaml`/`extension.yml`/`extension.json` must declare:

- `schemaVersion: '1.0'`
- stable reverse-domain `id` such as `example.customer`
- strict SemVer `version`
- non-empty unique `targets`: `admin`, `portal`, `standalone`
- `compatibility.comlino` and supported `databases`
- `lifecycle.activation: restart` and `preserveData: true`
- at least one of `backend` or `frontend`

Validated references stay inside the package root:

- backend contribution/component entries start with `./`;
- frontend path modules start with `./`;
- migrations/config schema/defaults paths start with `./`;
- traversal, absolute paths, backslashes and NUL are rejected.

Package metadata (`package.json`) must exist and its version must match the manifest.
SemVer ranges use `semver.validRange()`—do not add a narrower handwritten range regex.

Target rules:

- every backend component target must be declared by the extension;
- every frontend module target must intersect the extension targets, including package modules;
- remote/file URL module references are rejected; package names are local npm refs.

## Artifact store

Installed paths:

```text
extensions/<id>/<version>/<sha256>/
```

Rules:

- contents are immutable;
- SHA-256 is mandatory;
- Ed25519 signatures are optional and must match a configured trust root;
- unsigned artifacts are rejected unless `allowUnsigned` is explicitly set;
- staging and final directories are on the same filesystem and commit uses atomic rename;
- id/version/digest inputs must be validated before path resolution;
- integrity failures must fail closed, not be silently skipped;
- acquisition provenance (local/git/npm/zip/tgz, URI, git commit) is persisted in
  `artifact.json` and carried into the lock.

## Desired, lock, and plan

### Desired

`config/extensions.yaml` answers: "what does the operator want enabled for each target?"

```yaml
schemaVersion: '1.0'
extensions:
  example.customer:
    version: 0.1.0
    targets:
      portal: true
```

### Lock

`config/extensions.lock.yaml` is the approved resolved graph:

- exact selected version;
- digest;
- source/commit provenance;
- targets;
- exact versions of required dependencies, not manifest ranges.

The lock must be valid against the JSON Schema before writing.

### Plan

`plan` is a side-effect-free deployment change preview:

```text
INSTALL / UPGRADE / DOWNGRADE / REPLACE
ENABLE / DISABLE / REMOVE
MIGRATE / REBUILD_CLIENT
```

Plan behavior:

- resolve one version per extension for the current target;
- required dependencies must exist and satisfy ranges;
- optional missing dependencies are reported in `optionalMissing`;
- detect cycles, version conflicts, framework/target/database incompatibility;
- deterministic dependency-first order;
- lock dependencies are written as exact selected versions;
- `REPLACE` of frontend content schedules `REBUILD_CLIENT`;
- applied migration ids must not cause another extension's `MIGRATE`;
- a new/upgraded version with migrations schedules `MIGRATE`.

### Apply

`apply` is not migration, restart, activation or hot reload. It only writes the lock after:

1. schema/expiry validation;
2. target match;
3. plan revision equals next-lock revision;
4. current desired state + installed artifacts recompute the same next lock;
5. referenced artifacts still exist and digests match.

Never accept a caller-supplied `nextLock` as authoritative without recomputation.

## Dependency resolution

Resolution rules:

- one selected version per extension/target;
- desired version wins for a requested extension;
- missing required dependency → fail;
- optional missing → explicit degradation;
- version range mismatch → fail;
- dependency cycle → fail;
- framework/Cordis/Pactor/database/target compatibility → fail;
- order is dependency-first and deterministic.

Lock dependencies are resolved exact versions. A dependency not listed in desired state is
still installed for the target being planned.

## Activation

`ActivationManager` is a deployment state machine:

```text
DISABLED -> PENDING -> STARTING -> ACTIVE -> DRAINING -> DISABLED
                                           └-> FAILED
```

Rules:

- dependencies must be `ACTIVE` before activation;
- an active version must be deactivated before activating a different version;
- optional `ActivationLease` provides cross-process exclusion;
- a drain timeout leaves the state `DRAINING` (resource may still be releasing), not
  falsely `DISABLED`;
- mount failure calls unmount and records `FAILED`;
- activation is restart-based; it is not hot code replacement;
- production can persist records through `ActivationStore`.

## Loading at application startup

`loadDeployment()`:

1. reads `extensions.yaml` and installed artifacts;
2. resolves the enabled graph;
3. optionally verifies the approved lock with `verifyLock: true`;
4. loads pure contribution sources;
5. loads Cordis components;
6. returns artifacts/sources/components/warnings.

It does not migrate, activate or rebuild the client.

```ts
const deployment = await loadDeployment({
  root,
  target: 'portal',
  database: 'postgresql',
  verifyLock: true
})
```

Production startup should use `verifyLock: true`; without it the deployment controller is
the only lock consistency guard.

## Development workflow

### Create an extension

1. Create a standalone package with `extension.yaml`, `package.json`, compiled ESM entries,
   migrations and config defaults.
2. Keep `backend.contributions` side-effect free.
3. Put runtime behavior in a component that declares `inject` and cleans up effects.
4. Use `backend.components.shared` or a target-specific entry.
5. Keep frontend modules separate and target-scoped.
6. Validate:

```bash
comlino extension validate ./modules/customer
```

7. Pack:

```bash
comlino extension pack ./modules/customer --format zip
```

### Install and deploy

```bash
comlino extension install ./dist/customer.zip
comlino extension enable example.customer --target portal
comlino extension plan --out ./deploy/plan.json
comlino extension apply ./deploy/plan.json
comlino db migrate
# restart the application
```

Do not make `apply` run migrations or restart the process.

### Add authoring checks

- contribution code must not connect to a database or start timers during collection;
- components must not read `process.env` directly for every request; use config/security;
- migrations must be immutable after release;
- frontend URLs must not be fetched from untrusted remote sources;
- extension imports are trusted in-process code; isolation belongs outside this package.

## Review checklist

- [ ] Manifest id/version/targets/dependencies are valid and paths stay inside the package.
- [ ] Artifact id/version/digest are validated before path use.
- [ ] Integrity/signature failures fail closed.
- [ ] Lock stores exact dependency versions and valid source provenance.
- [ ] Plan can run without mutating desired/lock/database.
- [ ] Apply recomputes the expected lock and rejects tampering/staleness.
- [ ] Required dependencies are active before activation.
- [ ] Drain timeout is not reported as successfully disabled.
- [ ] `loadDeployment({ verifyLock: true })` is used in production entry points.
- [ ] Migration is a separate job; startup only loads contributions/components.
- [ ] Extension code is treated as trusted, reviewed, signed/allowlisted code.

## Common mistakes

- Editing an installed artifact directory in place.
- Treating `plan` as a scheduled job.
- Writing manifest ranges into the lock.
- Enabling an extension without an approved lock in production.
- Loading remote JavaScript as a frontend module.
- Calling `schema.update()` at startup instead of running migrations.
- Assuming activation is a cross-process lock without supplying a lease.
- Assuming an extension is sandboxed because it is a separate package.
