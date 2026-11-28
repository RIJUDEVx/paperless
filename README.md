# paperless

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](./LICENSE)

A PDF goes in, an LLM extracts the fields its document type expects, each with a verbatim evidence quote, and a reviewer checks every value against that quote. This is the Lomi Labs take-home ([brief](https://github.com/Lomi-Labs/take-home-assignment/blob/main/README.md)). Domain terms are in [GLOSSARY.md](./GLOSSARY.md).

**Status:** both slices are built. Slice 1: upload, extraction, live status, values and gaps, crash and `FLUSHALL` recovery, retry and resume. Slice 2: review (approve or correct), revised versions, and carry-over of unchanged reviews. The [requirements tracker](./docs/plan/slice-1.md) lists every requirement in the brief.

## Run it

```sh
docker compose up
```

That one command starts Postgres, Redis, the AI emulator, the server, the worker and the web app. It runs migrations once and seeds version 1 of the three sample documents. No `.env` file is needed.

1. Open <http://localhost:3001>. The sign-in form is prefilled with the demo reviewer (`reviewer@paperless.local` / `paperless-review`); press **Sign in**.
2. The three seeded documents reach `extracted` within seconds. Open the **market report**: every value sits beside its evidence, the PDF on the right highlights the evidence of the selected value, and `median_household_income` is a gap of class **absent**, because the report never states it.
3. Drop one of the PDFs in `fixtures/documents/` on the upload area (or choose it), confirm its document type, and press **Upload and extract**, e.g. the revised invoice `invoice-001.v2.pdf`. The page shows the extraction status and the current step live. The emulator only knows the sample documents; any other PDF needs `ANTHROPIC_API_KEY` (below), or it fails visibly as an LLM error.
4. Review: **Approve** each value of the invoice you uploaded, or **Correct** one with a value and a note. From the keyboard, `J`/`K` (or the arrow keys) move between values, `A` approves, `C` opens the correction, and `Esc` cancels it; after a review the next pending value is selected.
5. Upload a new version: on the same page, press **Upload new version** and choose `invoice-001.v2.pdf`; it uploads at once. After extraction, exactly the due date and the total wait for review, each beside its previous value and review. The other three show **carried over**.
6. Try a crash. The emulator answers in milliseconds, so slow it down first, then upload and restart the worker while the page says **Asking the LLM**:

   ```sh
   curl -s localhost:4014/_ai/rules | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const c=JSON.parse(s);c.timing={ttftMs:20000,chunkDelayMs:0};process.stdout.write(JSON.stringify(c))})' \
     | curl -s -X PUT localhost:4014/_ai/rules -H 'content-type: application/json' --data @-
   docker compose restart worker          # while the upload is extracting
   curl -s -X POST localhost:4014/_ai/reset   # back to instant replies
   ```

   The page shows **Resume**. Press it, and extraction continues without parsing the PDF again.

**Real LLM.** By default the worker talks to the [`emulate`](https://emulate.dev/docs/ai) AI emulator, which answers with scripted replies for the sample documents. To use the real Anthropic API instead, run `ANTHROPIC_API_KEY=sk-... docker compose up`. Each version shows the provider and model that extracted it.

### API with curl

Every endpoint except `GET /healthz` needs a session. Public sign-up is off: reviewer accounts are provisioned, and `docker compose up` creates the demo reviewer. Sign in and keep the bearer token:

```sh
TOKEN=$(curl -s -D - -o /dev/null http://localhost:3000/api/auth/sign-in/email \
  -H 'content-type: application/json' \
  -d '{"email":"reviewer@paperless.local","password":"paperless-review"}' \
  | grep -i '^set-auth-token' | cut -d' ' -f2 | tr -d '\r')

curl -s http://localhost:3000/documents -H "authorization: Bearer $TOKEN"
curl -s http://localhost:3000/documents -H "authorization: Bearer $TOKEN" \
  -F type=invoice -F file=@fixtures/documents/invoice-001.pdf
curl -s http://localhost:3000/documents/doc-invoice-001 -H "authorization: Bearer $TOKEN"
curl -s http://localhost:3000/documents/doc-invoice-001/progress -H "authorization: Bearer $TOKEN"

# review a value (ids come from GET /documents/:id)
curl -s http://localhost:3000/values/<value-id>/review -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' -d '{"verdict":"correct","value":"2025-10-15","note":"typo"}'
# upload a revised version
curl -s http://localhost:3000/documents/doc-invoice-001/versions -H "authorization: Bearer $TOKEN" \
  -F file=@fixtures/documents/invoice-001.v2.pdf
```

| Method | Path | |
|---|---|---|
| `POST` | `/documents` | multipart `type` (`invoice`, `lease`, `market_report`), `file` (PDF, at most 10 MB), optional `title`. Returns 201 `queued` before any LLM call. |
| `GET` | `/documents`, `/documents/:id` | The current version (the highest number), its status, and its values once `extracted`. A failed version carries `failureKind`, `failureReason` and `action` (`resume`, `retry` or `upload_new`). |
| `GET` | `/documents/:id/progress` | Counts of pending, approved, corrected and carried-over values, plus gaps by class. |
| `GET` | `/documents/:id/versions`, `/versions/:id` | Version history: the first lists a document's versions; the second returns one version with its values, every review per value, its parsed text, and its attempts with each one's prompt and raw response. |
| `POST` | `/versions/:id/retry` | Retries or resumes a document's latest version when it is `failed`. Answers 409 otherwise (an older failed version offers no action). |
| `POST` | `/documents/:id/versions` | multipart `file`: a revised PDF of the same document type. 201 `queued`; 409 while the current version is `queued` or `extracting`. |
| `POST` | `/values/:id/review` | `{"verdict":"approve"}` or `{"verdict":"correct","value":"…","note":"…"}`. Only values of the current, extracted version; 409 otherwise, 400 for a correction without a value. A correction is stored in the field's canonical form (`$2,350` → `2350.00`); one equal to the extracted value is stored as an approval. A verdict identical to the latest review is not stored again: 200 with `"recorded": false` instead of 201. The response says which `verdict` was stored. |
| `GET` | `/events` | Server-sent events: a snapshot, then every change. |

## Repository layout

```
apps/
  web/        TanStack Start review UI. Proxies /api to the server, so sessions stay same-origin.
  server/     Hono API, Better Auth, SSE, and the migrate-and-seed command
  worker/     BullMQ consumer that runs extraction attempts
  e2e/        Playwright tests against docker compose
packages/
  extraction/ parse PDF → LLM → evidence checks → locate. No database, no queue.
  jobs/       Postgres job ledger and its Redis adapters, shared by server and worker
  db/         Drizzle schema and migrations
  auth/       Better Auth config
  ui/         shadcn primitives and the Dot Matrix loader
  testkit/    containers for tests (Redis, AI emulator)
  config/     tsconfig and the Vitest test tiers
fixtures/     the brief's sample documents, unchanged
```

Every app and package has its own README, covering its public interface, configuration, tests and the rules for changing it:

| | |
|---|---|
| [apps/web](./apps/web/README.md) | Screens, the review keyboard, and how the UI talks to the server |
| [apps/server](./apps/server/README.md) | Routes, the review rules, live updates, and configuration |
| [apps/worker](./apps/worker/README.md) | How one extraction attempt runs, and recovery |
| [apps/e2e](./apps/e2e/README.md) | Each end-to-end test and what it proves |
| [packages/extraction](./packages/extraction/README.md) | The parse, LLM and evidence-check pipeline |
| [packages/jobs](./packages/jobs/README.md) | The Postgres ledger, the fence, the sweeper and carry-over |
| [packages/db](./packages/db/README.md) | The schema, the tables, and how to change them |
| [packages/auth](./packages/auth/README.md) | Sign-in, bearer tokens and the reviewer account |
| [packages/testkit](./packages/testkit/README.md) | Containers for integration tests, and the emulator |
| [packages/ui](./packages/ui/README.md) | The shared components, palette and rules |
| [packages/config](./packages/config/README.md) | Shared TypeScript and Vitest configuration |

The packages split along what changes for different reasons:
- **`extraction`** is one deep module. You give it a PDF and an LLM config, and it returns checked values. Its interface stays put when the queue or the database changes.
- **`jobs`** holds every rule about who may write what and when (ADR-0002), so the server and the worker cannot drift apart.
- **`server` and `worker`** are separate processes, so an upload never waits behind an LLM call, and "kill the worker" means one specific thing.

The backend runs its TypeScript directly on Node's type stripping. There is no build step, so the code that runs is the code under review.

## Schema

- **`document`**: id, type, title. Seeded documents keep the manifest ids, such as `doc-invoice-001`.
- **`document_version`**: one row per uploaded PDF, numbered from 1 and never changed or deleted.
  - Holds the user-visible extraction status (`queued`, `extracting`, `extracted`, `failed`), the failure kind and reason, and `current_attempt_id`.
  - The **parsed text**, text items and page sizes are written once, right after parsing. They are the only text evidence is checked against, and version N keeps its own text after N+1 exists.
- **`version_file`**: the PDF bytes, in their own table so no list query reads them ([ADR-0003](./docs/adr/0003-pdf-bytes-in-postgres.md)).
- **`extraction_attempt`**: one row per run against a version (first run, retry, resume).
  - It holds the internal state, the lease and claim token, the prompt, the raw response, model, usage, and errors.
  - At most one attempt per version is live, enforced by a partial unique index.
- **`value`**: one row per field per version, `unique(version_id, field)`.
  - A value is either data with its evidence, or a gap with a kind and a reason.
  - It also stores the model's raw value, an ambiguity flag, and evidence locations: character ranges plus one box per line, as page fractions.
- **`value`** also links its predecessor: `previous_value_id` (the same field in the newest earlier extracted version) and `changed` (whether its evidence or value differs, per ADR-0005).
- **`review`**: append-only verdicts on a value, either `approved`, or `corrected` with `corrected_value` and an optional note. A value's latest review is its current one.
  - A correction sits beside the extracted value and never replaces it, so every stored value keeps its verbatim evidence.
  - A carried-over review is a new row pointing at the review it copies (`carried_from_review_id`), so earlier versions keep their own reviews untouched.
  - A value's status follows from its latest review: **pending** (none), **approved**, **corrected**, or **carried over**. Progress counts these four as a partition.

## How extraction is coordinated

Postgres is the job ledger; Redis only wakes workers up ([ADR-0002](./docs/adr/0002-postgres-job-ledger.md)). A BullMQ job just says "look at attempt X" (`attempts: 1`, no kept jobs).

**Upload.** One transaction writes the version, its file and a `queued` attempt. The server then enqueues with a 500 ms cap: Redis can be down without the upload waiting.

**Run.**
1. A worker claims the attempt with a conditional update, so a duplicate delivery or a second worker gets nothing.
2. It renews a 60 s lease every 15 s.
3. It saves the parsed text and the LLM response as **checkpoints** as soon as each exists.
4. It writes every value in a single fenced transaction: only the version's current attempt, holding its claim token, can commit.

**Failure handling.**

| What happens | Result |
|---|---|
| Parse or LLM error | The version is `failed` with its reason and raw response, and offers Retry. |
| `docker compose restart worker` | The worker catches SIGTERM and marks its run **interrupted** before exiting. The browser shows Resume at once. |
| `kill -9` or OOM | The sweeper (every 10 s, in server and worker) finds the expired lease and marks the run interrupted within 60 s. The version is never stuck in `extracting`. |
| Resume | Reuses the parsed text, and the saved LLM response if one arrived, so the LLM is not called twice. |
| `FLUSHALL` | Only wake-up hints are lost. A running worker still commits. Queued attempts are re-enqueued by the sweeper, which reads only Postgres. |
| Redis down | Uploads still succeed. The sweeper enqueues once Redis is back. Live updates fall back to Postgres polling. |
| A process wakes up late | Its writes fail the fence and roll back, so values exist once per version. |

**Live updates** ([ADR-0001](./docs/adr/0001-sse-redis-push-postgres-fallback.md)):
- The worker publishes a small event on one Redis channel after every commit.
- Each server process holds one subscriber and pushes full document summaries read from Postgres, coalescing bursts of changes.
- Pub/sub is fire-and-forget, so one indexed Postgres query covers missed events: every 15 s while Redis is healthy, every 2 s while it is down, and only while someone is watching.
- The browser opens one `EventSource` per tab and shows a banner while it reconnects.

## Evidence checks

([ADR-0004](./docs/adr/0004-evidence-checks.md)) A value is kept only if both checks pass against its own version's parsed text:

1. **Verbatim check.** The evidence must appear in the text after normalisation: NFKC, curly quotes and dashes folded, and *all* whitespace removed. Removing whitespace matters because lease clauses wrap mid-sentence and the invoice pads with runs of spaces.
2. **Value check.** The value must be readable from its own evidence. Numbers compare as whole tokens, so `4` never passes on `4.2%`. Dates may be written several ways. Calculated values fail.

Failures become gaps, in three classes:
- **absent**: the field is not in the document.
- **unproven**: a value was claimed but failed a check.
- **unanswered**: the field was skipped.

Evidence that matches in more than one place keeps up to five locations and is flagged **ambiguous**. Field descriptions in the prompt steer the model past the sample documents' decoys: last quarter's vacancy rate, the two-bedroom rent, the late charge, and the "issued on" sentence in the revised invoice.

## Decisions the brief left open

| Decision | Choice | Why |
|---|---|---|
| Poll, stream or refresh | SSE with Redis push and a Postgres fallback | Statuses change while a reviewer watches; [ADR-0001](./docs/adr/0001-sse-redis-push-postgres-fallback.md). |
| Redis/Postgres line | Postgres holds every fact; Redis only wakes workers up | `FLUSHALL` must lose nothing; [ADR-0002](./docs/adr/0002-postgres-job-ledger.md). |
| Correction model | Beside the value, never replacing it | Every stored value keeps verifiable evidence. |
| New version while extracting | **Reject** with 409. The UI shows a progress screen and disables the version upload meanwhile. | The simplest rule that cannot mix versions or compare against an unfinished one. |
| What "unchanged" means | Same evidence passage (normalised like the verbatim check) **and** same value; never location | The revised invoice moves every line down; [ADR-0005](./docs/adr/0005-carry-over-by-evidence-and-value.md). |
| Which values are reviewable | Only the current, extracted version's | Earlier versions' reviews are history that carry-over reads. |
| Parsed text: store or re-parse | Store once, never change | Version N's checks always use version N's text. |
| Crash recovery | Surface it as **interrupted**, resume on request | The reviewer sees what happened; resuming reuses checkpoints. |
| Framework | Hono (the brief suggests Express, Nest or Fastify) | A typed client shared with the UI: a changed route breaks `pnpm check`. |
| PDF storage | Postgres `bytea`, in its own table, for now | One system of record; [ADR-0003](./docs/adr/0003-pdf-bytes-in-postgres.md). |

## Development

```sh
pnpm install
pnpm check              # lint and types, all packages (Turbo)
pnpm test               # unit + integration; needs Docker (Testcontainers)
pnpm test:e2e           # Playwright against docker compose
```

Set-up, the code rules and the pull request process are in [CONTRIBUTING.md](./CONTRIBUTING.md).

Integration tests run against real Postgres, Redis and AI emulator containers. They cover duplicate delivery, two workers on one attempt, Redis down at upload, `FLUSHALL` before and during a run, a hard kill with the late run fenced out, SIGTERM, resume without a second LLM call, a malformed reply then retry, a hallucinated quote, decoy values, upload validation, and SSE through both Redis and the fallback.

## Cut for time and next steps

**Cut:** a review history view in the UI (the API keeps every review).

**Next:**
- golden evals against real providers
- System One models (Jev) to check that a quote supports its value

All are listed in [docs/enhancements.md](./docs/enhancements.md).

**Known limits:**
- Every browser reaches Better Auth through the web proxy, so its sign-in rate limit sees one client IP. The proxy should forward `X-Forwarded-For`.
- The SSE fallback query scans every recently changed document, not only the ones being watched. That's cheap with its index, but it should be scoped at scale.

## At 10,000 documents

- PDF bytes move to object storage (S3 or R2), and the version keeps the key.
- The sweeper already uses `SKIP LOCKED` and partial indexes. It would also need batching and a cap per tick.
- SSE: list pages paginate and stream only visible documents. Fan-out moves to Postgres `LISTEN/NOTIFY` or a small event service.
- Cost and model routing should come from measured evals. Each attempt already stores its token usage.
- Stored prompts and responses need a retention and redaction policy, because they contain client text.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for the set-up, the commands, the code rules and what a pull request needs. The [Code of Conduct](./CODE_OF_CONDUCT.md) applies to every space the project uses.

## Security

Report a vulnerability privately through [GitHub's security advisories](https://github.com/RIJUDEVx/paperless/security/advisories/new), not in a public issue. [SECURITY.md](./SECURITY.md) lists what is in scope, and the demo credentials and the development secret that are published on purpose.

## License

Paperless is licensed under the [Apache License, Version 2.0](./LICENSE). See [NOTICE](./NOTICE) for the copyright line. The sample documents in `fixtures/` came with the take-home brief. The Apache licence covers this project's code, not those files; check the brief's terms before redistributing them.
