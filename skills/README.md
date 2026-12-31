# Skills

Comlino skills are organized by development phase/function, not by package. Keep the
skill count small: **design, dev, check, scaffold, page**.

## Skills

| Skill | Use |
|---|---|
| [cml-design](cml-design/SKILL.md) | Design features/contracts/access/data/page/extension plans before coding |
| [cml-dev](cml-dev/SKILL.md) | Backend implementation: app composition, API, auth/tenancy, domain/data, extensions, security |
| [cml-check](cml-check/SKILL.md) | Review, completeness/security audit, standards and regression gate |
| [cml-scaffold](cml-scaffold/SKILL.md) | CLI scaffolding/generation and local project workflows |
| [cml-page](cml-page/SKILL.md) | Pactor pages, navigation, UI modules, page access and static host |

`cml-dev` intentionally contains all implementation slices. Do not split API, auth,
data, extensions or security into separate skills. Page work is separate because it has
its own YAML/UI/access contract.

Implementation guides: [Cordis components and extensions](cml-dev/references/cordis-extensions.md),
[business component development and integration](cml-dev/references/business-components.md),
[frontend modules](cml-page/references/frontend-modules.md), and
[scaffold output and workflow](cml-scaffold/references/scaffold-workflow.md).

The canonical four-file extension package contract is
[docs/extension-package.md](../docs/extension-package.md): `extension.yaml`,
`package.json`, `pactor.module.json` and `resource-catalog.yaml`.

## Canonical check references

Every skill starts with [cml-check](cml-check/SKILL.md) and the relevant
standards:

- [Cross-module standards](cml-check/references/standards.md)
- [Code and file standards](cml-check/references/code-standards.md)
- [Integration, access and OpenAPI standards](cml-check/references/integration-standards.md)
- [Business status code standards](cml-check/references/status-codes.md)
- [Testing standards](cml-check/references/testing.md)
- [Database schema version management](cml-check/references/database-schema.md)
- [Review checklist](cml-check/references/review-checklist.md)
- [Reference index](cml-check/references/README.md)
- [Development guides](cml-check/references/development.md)

`cml-check` owns cross-module rules. Design/dev/scaffold/page skills add workflow and
scope-specific guardrails but must not create conflicting rules.

## Rules

- Source and tests are authoritative; report source/docs conflicts instead of guessing.
- Browser data scope is session-backed; scope cookies are mirrors and URL query scope
  parameters are ignored. Scoped routes declare `dataScope` and pass `ScopeAccessHandler`.
- Every tenant/workspace/project query uses entity-inheritance `DataRepository` with a
  branded `VerifiedDataScope`; global tables filter explicitly; explicit system access
  requires audited `runAsSystem(reason)`.
- `authenticated` means login only; resource permission requires `resource`.
- Missing Pactor page `access` means authenticated/private; explicit page
  `authenticated` is not implemented.
- Extension `apply` never migrates, activates or restarts.
- Admin and Portal are separate identity realms/processes sharing physical storage.
- Identity OTP: `cm_otp` stores only HMAC digests; plaintext codes travel only in the
  `identity.otp.send` (`IDENTITY_OTP_SEND_EVENT`) event payload to external listeners and
  must never be logged or audited. `security.otp.enabled` gates registration/contact-binding
  verification; password reset always requires a code; verification enforces
  realm/purpose/channel/target isolation, expiry, cooldown, attempt locking and one-time consume.
- Apps are realm shells: process assembly, menus, login, public shell pages. Business
  domains live in `packages/<domain>-{core,portal,admin}`; portal/admin endpoints/pages
  are separate packages and never import each other.
- Startup bootstrap is optional: `config/bootstrap/{roles,users}.yaml`; roles use flat
  `resources` codes. Existing users keep passwords; repeated startup is idempotent.
- `comlino release` produces per-realm tgz + SHA-256; deployment wrappers add
  `scripts/service.sh|mjs` for start/stop/restart/status when required.
- Production migration is independent from application startup.
- Keep code/docs/tests/schema references synchronized; remove dead code and empty dirs.
- Business code is feature-first; server layers are `<feature>/{domain,repository,service,endpoint}`; one endpoint file registers one route and model/VO/request/constants stay in separate files.
- Minimal module granularity: one implementation class per file; split services and repositories by business capability/aggregate; new/touched files stay within ≤300 lines, ≤50-line functions and ≤15 methods per class; no `utils.ts`/`helpers.ts`/`common.ts` dumping files (see [code standards](cml-check/references/code-standards.md#31-minimal-module-granularity)).
