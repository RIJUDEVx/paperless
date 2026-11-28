# paperless

A take-home for Lomi Labs. A PDF goes in, an LLM extracts the fields its document type expects, each with a verbatim evidence quote, and a reviewer approves or corrects every value, including after a revised version arrives. The spec is the brief: [Lomi-Labs/take-home-assignment](https://github.com/Lomi-Labs/take-home-assignment) `README.md`. Deadline: Saturday 28 November 2026, 23:59 UTC.

# Concepts

Domain language lives in [GLOSSARY.md](./GLOSSARY.md). Use its terms in code, UI copy, and commits.

## Invariants

The reviewers test these. Each one holds on every code path, including retries and crash recovery.

- **Postgres is the system of record.** Redis only coordinates jobs. After `FLUSHALL` and a restart, no value, review, or visible job outcome is lost, and no version is stuck in `extracting`.
- **Idempotent extraction.** Extracting the same version twice (retry, recovery, double submit) produces one set of values.
- **Verbatim evidence.** A value is kept only if its evidence appears in the parsed text of the version being extracted; otherwise it is stored as a gap with a reason. Version N's checks and review screen always use version N's text.
- **Failure is a state.** A parse or LLM error leaves the version `failed` and retryable.
- **History is append-only.** Earlier versions, their values, and their reviews stay queryable.
- **Uploads are instant.** `POST /documents` and `POST /documents/:id/versions` return before any LLM call.

# Inner loop

Before calling work done:

1. **Orient**: read the brief's section for the area and the matching `GLOSSARY.md` terms.
2. **Verify**: `pnpm check` (lint and types) and `pnpm test`, both green. The integration tier needs Docker running.
3. **Decide**: a choice the brief leaves open becomes an ADR in `docs/adr/` (format: the `grilling` skill), and the README's decisions section links it.
4. **Docs**: user-visible behaviour goes in `README.md`.

# Rules

- **Root scripts only**: `pnpm check`, `pnpm fix`, `pnpm test` (or one tier: `pnpm test:unit`, `pnpm test:integration`), `pnpm build`, `pnpm db:*`. Each runs through Turbo, which caches it against the right inputs.
- **Root cause**: a failing check gets fixed and re-run until green. A justified exception is a scoped entry in `oxlint.config.ts` `overrides` with its reason; `oxlint-disable`, `@ts-ignore`, and `any` need the user's yes first.
- **Catalogs**: `catalogMode: strict`. A new dependency gets an entry in `pnpm-workspace.yaml` and `catalog:` in the manifest.
- **`#/` imports**: a package names its own files through `#/` with the real extension (`#/lib/auth-client.ts`). TypeScript adds no extension to package.json `imports` targets.
- **Generated files** (`routeTree.gen.ts`, `packages/db/src/schema/auth.ts`, `packages/db/src/migrations/`) change through their generator.

# Testing

A test earns its place by catching a named defect.

- **Integration is the default.** Every tested behaviour above crosses a Postgres, Redis, or LLM seam, so prove it in `test/*.integration.test.ts` against real containers (`@paperless/db/test-database`). The LLM is the one seam to fake, with recorded responses that include a hallucinated quote and a malformed reply.
- **Unit tests** (`*.unit.test.ts` beside the module) cover pure logic such as evidence normalisation and carry-over matching, as properties or as a named list of failure cases.
- **Delete restatements**: a test that changes whenever the implementation changes asserts the implementation.

# Reach

- **Product**: [PRODUCT.md](./PRODUCT.md). Read before UI work: users, purpose, and the review screen's requirements.
- **Review**: [CODING_STANDARDS.md](./CODING_STANDARDS.md). Read when reviewing a diff.
- **Decisions**: `docs/adr/`. Read before changing package boundaries, the schema, or job coordination.
- **Lint policy**: `oxlint.config.ts` records every departure from Ultracite with its reason; the `ultracite` skill covers commands.
