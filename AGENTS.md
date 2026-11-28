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
2. **Verify**: `pnpm check` (lint and types) and `pnpm test`, both green; `pnpm test:e2e` for anything a reviewer sees. Integration and e2e need Docker running.
3. **Decide**: a choice the brief leaves open becomes an ADR in `docs/adr/` (format: the `grilling` skill), and the README's decisions section links it.
4. **Docs**: user-visible behaviour goes in `README.md`.

# Rules

- **Root scripts only**: `pnpm check`, `pnpm fix`, `pnpm test` (or one tier: `pnpm test:unit`, `pnpm test:integration`), `pnpm test:e2e`, `pnpm build`, `pnpm db:*`. Each runs through Turbo, which caches it against the right inputs.
- **Root cause**: a failing check gets fixed and re-run until green. A justified exception is a scoped entry in `oxlint.config.ts` `overrides` with its reason; `oxlint-disable`, `@ts-ignore`, and `any` need the user's yes first.
- **Catalogs**: `catalogMode: strict`. A new dependency gets an entry in `pnpm-workspace.yaml` and `catalog:` in the manifest.
- **Settings**: every environment variable is declared in the root `.env.schema` and read through `varlock/env`. Values go in a git-ignored `.env` or `.env.local`.
- **`#/` imports**: a package names its own files through `#/` with the real extension (`#/lib/auth-client.ts`). TypeScript adds no extension to package.json `imports` targets.
- **Generated files** (`routeTree.gen.ts`, `packages/db/src/schema/auth.ts`, `packages/db/src/migrations/`) change through their generator. Vendored code (`packages/ui/src/vendor/`) changes by re-pulling it from its registry.

# Testing

A test earns its place by catching a named defect.

- **Integration is the default.** Every tested behaviour above crosses a Postgres, Redis, or LLM seam, so prove it in `test/*.integration.test.ts` against real containers: Postgres from `@paperless/db/test-database`, Redis and the AI emulator from `@paperless/testkit`. The LLM is the one seam to fake, and the emulator fakes it: tests swap scenarios (hallucinated quote, malformed reply, slow reply, provider error) with `emulator.setRules`.
- **E2E** (`pnpm test:e2e`, `apps/e2e/test/*.e2e.test.ts`): Playwright against the full `docker compose` stack. It proves the reviewer's experience, including container restarts. Uncached; needs Docker.
- **Unit tests are the exception**: only for what no integration test can reach, such as the normalisation round-trip property and the strict-schema keyword guard (Anthropic rejects what the emulator accepts). Each sits beside its module as `*.unit.test.ts`.
- **No sleeps, no wall-clock bounds**: wait on a signal (an event, a resolved promise); move time through a seam (`ledger.sweepExpired(lookaheadSeconds)`).
- **Delete restatements**: a test that changes whenever the implementation changes asserts the implementation.

# Reach

- **Product**: [PRODUCT.md](./PRODUCT.md). Read before UI work: users, purpose, and the review screen's requirements.
- **Review**: [CODING_STANDARDS.md](./CODING_STANDARDS.md). Read when reviewing a diff.
- **Decisions**: `docs/adr/`. Read before changing package boundaries, the schema, or job coordination.
- **Lint policy**: `oxlint.config.ts` records every departure from Ultracite with its reason; the `ultracite` skill covers commands.
