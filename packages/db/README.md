# @paperless/db

The Drizzle schema, the migrations and the database handle. Postgres is the system of record, so every table the app relies on is defined here, and every other package gets its types from here.

## Exports

| Import | Gives |
|---|---|
| `@paperless/db` | `createDb(env)`, the `Database` type and the relations. |
| `@paperless/db/domain` | The domain tables and their enums (`document`, `documentVersion`, `versionFile`, `extractionAttempt`, `value`, `review`), plus `DOCUMENT_TYPES`, `EXTRACTION_STATUSES`, `FAILURE_KINDS`, `ATTEMPT_STATES`, `GAP_KINDS`, `FIELD_TYPES` and `REVIEW_VERDICTS`. |
| `@paperless/db/schema/auth` | The Better Auth tables (user, session, account, verification). |
| `@paperless/db/migrate` | `migrateDatabase`, which applies the migrations. |
| `@paperless/db/test-database` | `startTestDatabase()`, which starts a Postgres container and returns `{ db, connectionString, stop }`. |

`createDb` takes `{ DATABASE_URL }`. It uses `drizzle-orm/node-postgres`.

## Tables

| Table | One row is | Notes |
|---|---|---|
| `document` | one uploaded document | `id`, `type`, `title`. Seeded documents keep their fixture ids, such as `doc-invoice-001`. |
| `document_version` | one PDF in a document's history | Numbered from 1. Holds the status, the failure kind and reason, `current_attempt_id`, and the parsed text and page sizes once parsed. Never changed after it's written, except its status and attempt pointer. |
| `version_file` | the PDF bytes of one version | Kept apart so list queries never read the bytes ([ADR-0003](../../docs/adr/0003-pdf-bytes-in-postgres.md)). |
| `extraction_attempt` | one run against a version | The state, lease expiry, claim token, worker id, prompt, raw response, provider, model, usage and error. A partial unique index allows one live attempt per version. |
| `value` | one field of one version | Unique on `(version_id, field)`. Either data (value, evidence, evidence locations) or a gap (kind, class, reason). Also stores the model's raw value, an ambiguity flag, `previous_value_id` and `changed`. |
| `review` | one verdict on a value | Append-only. `approved`, or `corrected` with `corrected_value` and an optional note. `carried_from_review_id` links a carried-over review to the one it copies. A value's latest review is its current one. |

Relations are declared in `src/relations.ts`, so Drizzle's relational queries (`db.query.*`) can load them.

## Schema rules

- **History is append-only.** No update or delete path for versions, values or reviews. Reviews are inserted, never edited.
- **Versions keep their own text.** Version N's parsed text is what its evidence is checked against, even after N+1 exists.
- **Enums live in code.** The `*` arrays in `src/schema/domain.ts` are the source of the Postgres enums and of the TypeScript types, so they can't drift apart.

## Changing the schema

Generated files change only through their generator:

| Path | How it changes |
|---|---|
| `src/migrations/` | Written by `pnpm db:generate`. Don't edit by hand. Each migration is a folder with `migration.sql` and `snapshot.json`. |
| `src/schema/auth.ts` | Generated from Better Auth's config. Regenerate; don't edit. |
| `src/schema/domain.ts` | Hand-written. After a change, run `pnpm db:generate`, then review the new migration. |

Steps for a schema change:

1. Edit `src/schema/domain.ts`.
2. Run `pnpm db:generate`. Read the SQL it writes.
3. Run `pnpm db:migrate` against a local database, then `pnpm test:integration`.
4. If the change touches a rule in an ADR, read the ADR first. [ADR-0002](../../docs/adr/0002-postgres-job-ledger.md) covers the ledger tables.

## Commands

Run from the repo root (they go through Turbo):

| Command | Does |
|---|---|
| `pnpm db:start` | Starts only the Postgres container. |
| `pnpm db:generate` | Writes a migration from the schema changes. |
| `pnpm db:migrate` | Applies pending migrations (`drizzle-kit migrate`). |
| `pnpm db:push` | Pushes the schema straight to a database, without a migration. For experiments only. |
| `pnpm db:studio` | Opens Drizzle Studio. |
| `pnpm db:stop`, `pnpm db:down` | Stop the Postgres container, or remove it. |

Compose runs the migrations once through the `migrate` service, and the seed after that. See [`apps/server`](../../apps/server/README.md).

## Tests

Run from the repo root: `pnpm test:integration`.

### Integration: `test/migrations.integration.test.ts`

| Test | What it guards |
|---|---|
| every migration applies to a fresh Postgres 18 | The migrations run in order on an empty Postgres 18, and the result has exactly the expected tables. A migration that is missing, or a stray table, fails here. |

