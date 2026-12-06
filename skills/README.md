# Skills

Comlino framework review skill. Skills only describe public contracts, source-level
rules and commands; they must not embed generated business logic.

## Skill

| Skill | Use |
|---|---|
| [comlino-check](comlino-check/SKILL.md) | Evidence-based code review, completeness/security audit and regression checks for Comlino |

## References

All module standards and development guidance live inside the skill's `references/`
directory; they are documents, not separate skills.

- [Module reference index](comlino-check/references/README.md)
- [base](comlino-check/references/base.md)
- [core](comlino-check/references/core.md)
- [service](comlino-check/references/service.md)
- [console](comlino-check/references/console.md)
- [web](comlino-check/references/web.md)
- [extensions](comlino-check/references/extensions.md)
- [module development guides](comlino-check/references/development.md)
- [review checklist](comlino-check/references/review-checklist.md)

## Boundaries

- `@comlino/base` is pure contracts.
- `@comlino/core` is technical infrastructure.
- `@comlino/extensions` owns install/plan/apply/activation, not business domains.
- Admin and Portal are separate application/identity domains.
- Extension code is trusted in-process code in v1; it is not a sandbox.
- Migrations are an independent deployment job.
