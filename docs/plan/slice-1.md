# Slice 1 plan: upload, extract, watch, read

Status: refined after a three-model review (Opus 5.5, DeepSeek V4.1 Flash, Muse Spark 1.3). Spec: the brief, [Lomi-Labs/take-home-assignment `README.md`](https://github.com/Lomi-Labs/take-home-assignment/blob/main/README.md). Domain terms: [`GLOSSARY.md`](../../GLOSSARY.md). Decisions with lasting weight: [`docs/adr/`](../adr/). Work beyond the brief: [`docs/enhancements.md`](../enhancements.md). Deadline: Saturday 28 November 2026, 23:59 UTC.

## 1. Core assignment requirements tracker

Every requirement the brief states, plus the ones the review showed it implies. `S1` = this slice, `S2` = review and re-extraction, `S3` = docs and submission. Tick a row only when a test or a recorded manual check proves it.

| # | Requirement | Slice | Proof |
|---|---|---|---|
| R1 | Turborepo on pnpm workspaces; `turbo.json` runs build, lint, check-types, test:unit, test:integration, test:e2e. Every workspace defines every task it should run (Turbo skips a missing script silently); new env vars listed in `globalEnv` | S1 | `turbo run check-types --dry=json` lists every workspace |
| R2 | One `docker compose up` on a fresh clone starts everything, runs migrations once, seeds v1 of the 3 fixture documents idempotently | S1 | e2e boots from a clean clone; second `up` changes nothing |
| R3 | `POST /documents` (type + file, optional title) returns 201 before any LLM call, **even when Redis is down** | S1 | integration: upload with Redis stopped returns fast, row `queued` |
| R4 | `POST /documents/:id/versions` uploads a new PDF; also instant | S2 | integration |
| R5 | `GET /documents/:id`: current version (= highest number), its status, values once `extracted` (shape in §4) | S1 | integration |
| R6 | `POST /values/:id/review`: approve or correct; one correction model across API and UI | S2 | integration + e2e |
| R7 | `GET /documents/:id/progress`: pending / approved / corrected / carried-over counts (definition in §4) | S1 shape, S2 meaning | integration |
| R8 | Postgres is the system of record; BullMQ on Redis coordinates extraction and is only a wake-up hint ([ADR-0002](../adr/0002-postgres-job-ledger.md)) | S1 | design + R10–R13 tests |
| R9 | LLM-based extraction: parse PDF text, send it to an LLM with structured output, ask for the type's fields. Real Anthropic when `ANTHROPIC_API_KEY` is set, the emulator otherwise; each attempt records provider and model, and the UI shows it | S1 | integration (emulator) + one opt-in real-provider run |
| R10 | Restart or kill mid-extraction: the version completes or becomes visibly retryable; never stuck in `extracting` | S1 | integration: kill worker mid-call |
| R11 | Extracting a version twice (retry, recovery, double delivery, two workers) yields one set of values | S1 | integration: duplicate delivery + concurrent workers |
| R12 | A parse or LLM error leaves the version `failed`, with its reason, and retryable | S1 | integration: malformed reply → `failed` → retry → `extracted` |
| R13 | `FLUSHALL` + restart loses no value, review, or visible job outcome; mid-extraction versions end completed or retryable | S1 | integration: FLUSHALL during the LLM call and between commit and enqueue |
| R14 | Every value carries evidence that passes the verbatim check against its own version's parsed text; otherwise it is a gap (`value: null` + reason) | S1 | integration: hallucinated-quote rule → gap |
| R15 | A field the LLM can't find is a gap with a reason, never a guess | S1 | integration: market report `median_household_income` → gap |
| R16 | Version N's checks and screens always use version N's stored parsed text, including after N+1 exists | S1 store, S2 prove | integration in S2 |
| R17 | Prompt and raw response stored per extraction attempt, **including failed and malformed ones** | S1 | integration: malformed reply's raw text stored |
| R18 | Re-extraction: evidence unchanged → review kept, value carried over | S2 | integration |
| R19 | Evidence changed → pending, with previous value and its review shown beside it | S2 | integration + e2e |
| R20 | Nothing deleted; earlier versions, values, reviews queryable (`GET /documents/:id/versions`, `GET /versions/:id`) | S1 schema + endpoints, S2 reviews | integration |
| R21 | New version while the previous is still extracting: **reject** with 409 (D23), documented in the README, shown in the UI as the progress screen | S2 (S1 has one version per document) | integration: upload v2 during v1 extraction → 409 |
| R22 | "Unchanged" survives text shifting; the revised invoice leaves exactly `due_date` and `total_amount` pending, the other three carried over | S2 | integration on the real v1/v2 text |
| R23 | Document list: status, current version, review progress; live updates justified (SSE, [ADR-0001](../adr/0001-sse-redis-push-postgres-fallback.md)). Needs `GET /documents` | S1 list + status, S2 progress | e2e |
| R24 | Detail view: each value beside its evidence | S1 | e2e |
| R25 | Approve / correct per value; correction takes a value and an optional note | S2 | e2e |
| R26 | Gaps visible with their reasons | S1 | e2e |
| R27 | After re-extraction: carried-over distinguishable from pending; changed values show previous value and review | S2 | e2e |
| R28 | Reviewer sees what needs attention within five seconds: attention ordering (failed → extracting → pending → done), one primary action per row, gap count visible | S1 list order, S2 detail | manual check, recorded |
| R29 | Tests cover what is most likely to break (named list in §7) | S1/S2 | `pnpm test`, `pnpm test:e2e` |
| R30 | README: run + first click (incl. curl sign-in), layout and why, schema and why, Redis/Postgres coordination and failure, open decisions → ADRs, cuts, 10,000-document changes, why Hono | S3 | review |
| R31 | Agent session logs as a public gist; optional video | S3 | links open in a private window |
| R32 | Deploy if able; share the link | S3 optional | link |
| R33 | A `failed` version is retryable from UI and API: `POST /versions/:id/retry`, 409 unless it is the latest version and `failed`. An interrupted version shows **Resume ▶** and reuses its checkpoints (D25–D27) | S1 | integration + e2e |
| R34 | Upload validation: type ∈ the three types (422), file present (400), `%PDF-` signature (415), ≤ 10 MB (413) | S1 | integration |

## 2. Decisions

From the grilling session (user decisions), refined where the review found a gap. "Refined" rows keep the user's intent and add what it needed.

| # | Decision |
|---|---|
| D1 | Full real pipeline in S1; the `emulate` AI emulator (vercel-labs, pinned) stands in for the LLM. **Refined**: compose uses real Anthropic when `ANTHROPIC_API_KEY` is set, so graders can exercise a real model |
| D2 | Processes: `apps/server` (Hono), `apps/worker` (BullMQ consumer), a one-shot `migrate` service; packages below |
| D3 | Better Auth stays, moved into Hono; every endpoint needs a session; a demo reviewer is seeded. **Refined**: drop `tanstackStartCookies()` (needs a TanStack request context); add Better Auth's `bearer()` plugin so `curl -H "Authorization: Bearer …"` works; README opens with a working sign-in curl line |
| D4 | Web calls Hono through `hc`. **Refined**: the web origin proxies `/api/*` to the server (unbuffered, so SSE streams), so `hc` uses a relative base and cookies are same-origin: no CORS credentials, no `withCredentials` on `EventSource`. The server stays directly reachable for curl. `AppType` is exported type-only from `apps/server` |
| D5 | Live status over SSE; loaders from the Dot Matrix shadcn registry |
| D6 | Upload form: document-type dropdown + one PDF-only file input; server re-checks (R34) |
| D7 | S1 output is read-only: one row per field, value or gap + reason, evidence beside it; plus the document list |
| D8 | PDF bytes in Postgres for now, **in their own `version_file` table** so no list or detail query can drag them along ([ADR-0003](../adr/0003-pdf-bytes-in-postgres.md)) |
| D9 | AI SDK structured output, Anthropic provider, Sonnet 5.5, Valibot schemas. **Refined**: schema obeys Anthropic's strict subset (see §5); temperature 0 |
| D10 | `fixtures/` copied in; the seed uses manifest ids as document ids and manifest titles |
| D11 | Emulator service `ai`, pinned, `strict: true`, rules keyed on prompt content. **Refined**: tests switch scenarios (hallucinated quote, malformed reply, slow reply, 5xx) through `PUT /_ai/rules`; compose ships only the fixture rules |
| D12 | Integration tier is the default; e2e (Playwright on compose) as uncached `test:e2e`; unit tests only where integration can't reach (pure text normalisation, offset mapping, schema-keyword guard) |
| D13 | Parse with unpdf (`getDocumentProxy` + `page.getTextContent()`), build parsed text from text items, store it and the item geometry per version, immutable. The LLM receives exactly the stored string |
| D14 | Pipeline: parse → LLM → verbatim check → value check → locate → fenced persist → publish. **Refined**: evidence = "the shortest contiguous passage containing the field's label or subject and its value; it may span lines; prefer a labelled line over a narrative mention". "Whole line" is dropped: lease clauses wrap mid-sentence |
| D15 | Value check, **refined to numeric tokens, not digit substrings** (`4` must not pass on `4.2%`, `235` must not pass on `$2,350.00`). Details in [ADR-0004](../adr/0004-evidence-checks.md) |
| D16 | Ambiguous evidence: keep the value, store every location (cap 5), flag it. Carry-over compares normalised evidence **and** normalised value, never location |
| D17 | Evidence location stored per value: raw char range + one box per line, as page fractions. PDF highlight later |
| D18 | Live updates per [ADR-0001](../adr/0001-sse-redis-push-postgres-fallback.md). **Refined**: one SSE stream per tab (`/api/events`, client filters), not one per open document (browsers allow 6 HTTP/1.1 connections per origin) |
| D19 | Deferred to S2: new versions, carry-over, mid-extraction policy, review actions. Evals and System One models stay TODO ([enhancements](../enhancements.md)) |
| D20 | **New**: job coordination per [ADR-0002](../adr/0002-postgres-job-ledger.md): Postgres lease + heartbeat + write fencing; BullMQ `attempts: 1`, `removeOnComplete/Fail: true`; a Postgres-timed sweeper in server and worker; every retry or resume creates a new extraction attempt |
| D21 | **New**: the Redis producer connection uses `enableOfflineQueue: false` and a 500 ms timeout on `add`; failures are logged and swallowed, the sweeper enqueues later. Uploads stay instant with Redis down |

### Decisions made after the review

| # | Decision |
|---|---|
| D22 | R6: a correction sits beside the extracted value. The value stays as extracted; the review row holds `corrected_value` and `note`. History stays append-only |
| D23 | R21 is **reject**: the UI shows a progress screen during extraction, so a reviewer cannot upload over it, and the API enforces the same rule. `POST /documents/:id/versions` returns 409 while the current version is `queued` or `extracting`. The README names this as the brief's "reject" choice |
| D24 | Gaps are pending until reviewed: a gap approval confirms the field is absent, a correction supplies the value. Each gap has a gap class (absent / unproven / unanswered, mapping in §5). The UI shows the class as a badge with the specific reason beneath. Progress reports `gaps: {absent, unproven, unanswered}` |
| D25 | An attempt that dies while `running` becomes `failed` with `failure_kind = 'interrupted'` and waits for the reviewer to press **Resume**. No automatic recovery of running attempts. Attempts that were only `queued` keep being enqueued automatically after a restart or `FLUSHALL` ([ADR-0002](../adr/0002-postgres-job-ledger.md)) |
| D26 | Detecting a crash and telling the browser: the worker catches SIGTERM, marks its attempt interrupted and publishes before exiting (compose `stop_grace_period: 10s`). The sweeper catches an expired lease after a hard kill (≤ 60 s). The browser shows a "connection lost, reconnecting…" banner when its SSE stream drops |
| D27 | Checkpoints: parsed text, text items and page sizes are saved right after parsing (written only if null; fixed per version). A complete LLM response saved on an attempt is reused by the next attempt, which records `resumed_from_attempt_id`. Retry and Resume share one endpoint and one code path; the UI labels it **Resume ▶** for `interrupted` and **Retry** otherwise. A malformed response is not a reusable checkpoint |
| D28 | When a version cannot be resumed (a permanent `parse` failure), its screen offers uploading a new document instead |

## 3. Packages and processes

```
apps/
  web/        TanStack Start UI; proxies /api/* to server; hc client; EventSource on /api/events
  server/     Hono: REST API, Better Auth, SSE fan-out, enqueue, sweeper
  worker/     BullMQ consumer: claims attempts, runs the pipeline, heartbeats, sweeper
packages/
  db/         Drizzle schema, migrations, programmatic migrate + seed entrypoints, test-database helper
  extraction/ the pipeline as one deep module: extract(version) -> outcome. Inside: unpdf parse, prompt, LLM call, checks, locate
  jobs/       the Postgres job ledger + queue adapter shared by server and worker: enqueue, claim, heartbeat, complete, fail, sweep, retry
  auth/       Better Auth config (existing; plugin set changes per D3)
  ui/         shadcn primitives + Dot Matrix loaders
  config/     tsconfig, vitest tiers
fixtures/     the brief's fixtures
```

Compose services: `postgres`, `redis` (healthcheck, `--maxmemory-policy noeviction`), `ai` (emulator, `--host 0.0.0.0 --base-url http://ai:4014`), `migrate` (`restart: "no"`: programmatic drizzle `migrate()`, then seed), `server` and `worker` (`depends_on: migrate: service_completed_successfully`), `web`. Every env var has a literal default so a fresh clone runs without an `.env`; the Dockerfile's build secrets go away.

## 4. API (S1 surface, S2 additions marked)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/*` | Better Auth |
| GET | `/documents` | List: id, type, title, current version number + status, progress, updatedAt; attention order |
| POST | `/documents` | multipart `type`, `file`, optional `title` (default: file name without `.pdf`). 201 `{documentId, versionId, status: "queued"}` |
| GET | `/documents/:id` | See shape below |
| GET | `/documents/:id/progress` | `{pending, approved, corrected, carriedOver, gaps: {absent, unproven, unanswered}, total}`; in S1 everything extracted is pending |
| GET | `/documents/:id/versions` | Version summaries (number, status, createdAt) |
| GET | `/versions/:id` | One version: status, values, attempts (state, model, timings, error), parsed text |
| GET | `/versions/:id/pdf` | The PDF bytes, for the later highlight |
| POST | `/versions/:id/retry` | 202; 409 unless it is the latest version and `failed`. Resumes from checkpoints when the failure was `interrupted` |
| GET | `/events` | SSE: snapshot on connect, then one snapshot per change; `step` sub-events while extracting; an interruption arrives as a snapshot with `failureKind: "interrupted"` |
| POST | `/documents/:id/versions` | S2; 409 while the current version is `queued` or `extracting` |
| POST | `/values/:id/review` | S2 |

`GET /documents/:id`:

```ts
{
  id, type, title,
  currentVersion: {
    id, number, status,
    failureKind: "interrupted" | "parse" | "llm_timeout" | "llm_error" | "invalid_output" | "internal" | null,
    failureReason: string | null,
    action: "resume" | "retry" | "upload_new" | null,   // what the failed screen offers
    provider, model,
  },
  values: Value[],            // [] unless currentVersion.status === "extracted"
  versions: { id, number, status, createdAt }[],
}
Value = {
  id, field, fieldType,
  value: string | null,       // canonical per type: money "6126.45", date ISO, percent "4.2", number "24"
  llmValue: string | null,    // as the model returned it
  evidence: string | null,
  gap: {
    class: "absent" | "unproven" | "unanswered",
    kind: "not_found" | "evidence_not_verbatim" | "value_not_in_evidence" | "invalid_type" | "not_returned",
    reason: string,
  } | null,
  ambiguous: boolean,
  locations: { start, end, boxes: { page, x, y, w, h }[] }[],
}
```

Snapshot and list queries select explicit columns and never touch `version_file` or `parsed_text`.

## 5. Extraction pipeline details

**Parse.** `getTextContent()` per page; group items into lines by `transform[5]` (y), order by `transform[4]` (x); join items in a line with a space when the x-gap exceeds ~0.25 × font size and neither side has whitespace; join lines with `\n`, pages with `\n\f\n`. Record each item's `[start, end)` in the parsed text and its box. Empty text → `failed` (`parse`: "no text layer", permanent). Encrypted or corrupt → `failed` (`parse`, permanent). Fixture fact: each fixture line is one text item.

**Prompt.** System instructions + the type's fields with field descriptions + the parsed text inside clear delimiters, treated as data. Rules: copy evidence exactly (shortest passage with label/subject and value, may span lines, prefer labelled lines); never calculate; return a gap with a reason when a field is absent. Field descriptions name the fixtures' decoys generically (current-period figures, not prior or forecast; one-bedroom, not two-bedroom; the rent, not the late charge; the `Issue Date:` line, not narrative mentions; percent as written, e.g. `4.2`; quarter as written, e.g. `Q3 2025`).

**Schema (Anthropic strict subset).** Per document type, one object: `{ [field]: { found: boolean, value: string | null, evidence: string | null, gap_reason: string | null } }`. Every property required, `additionalProperties: false`, only `v.nullable` (never `v.optional`), no `oneOf`, `pattern`, `format`, `minimum`/`maximum`, length limits; strip `$schema`. Values come back as strings; code does all typing. A unit test walks each generated schema and fails on a banned keyword (the emulator may accept what Anthropic rejects). Unknown keys rejected; an omitted field becomes a `not_returned` gap so every version has a full field set.

**LLM call.** AI SDK `generateObject`, temperature 0, `maxRetries: 2` (transient 429/5xx/network), `AbortSignal.timeout(90 s)`. Prompt stored on the attempt before the call; raw response stored after, including `NoObjectGeneratedError.text` on a malformed reply.

**Verbatim check** ([ADR-0004](../adr/0004-evidence-checks.md)). Normalise both sides: NFKC, NBSP/thin spaces to space, curly quotes to straight, en/em dashes to hyphen, then **remove all whitespace**. Build the normalised text with an `Int32Array normToRaw` map at the same time. Count matches; 0 → gap `evidence_not_verbatim`; >1 → `ambiguous`.

**Value check.** Money/number/percent: parse every numeric token in the evidence (`[\d,]+(\.\d+)?`, commas stripped) and require one to equal the canonical value numerically (`$1,985` = `1985.00`; `twenty-four (24)` passes on 24). Percent stored as written (`4.2`). Dates: accept ISO, `Month D, YYYY`, `D Month YYYY`, `MM/DD/YYYY` (US, documented) and require the canonical ISO date among them. Strings: case-insensitive normalised containment (`MERIDIAN OFFICE SUPPLIES LLC`). Failure → gap `value_not_in_evidence`. Unparseable value for its type → gap `invalid_type`.

**Gap classes.** `not_found` → absent; `evidence_not_verbatim`, `value_not_in_evidence`, `invalid_type` → unproven; `not_returned` → unanswered. The class is derived from the kind, never stored separately.

**Checkpoints.** Parse writes `parsed_text`, `text_items`, `page_sizes` on the version immediately (`WHERE parsed_text IS NULL`, fenced by the claim). The LLM stage first looks for a reusable response: the attempt named by `resumed_from_attempt_id` with a complete, schema-valid `raw_response`. If one exists, the call is skipped. Checks, locate and persist always run, because they take milliseconds.

**Locate.** Map each normalised match `[s, e)` to raw `[normToRaw[s], normToRaw[e-1] + 1)`, then to the items it overlaps, then to one merged box per line, as fractions of the page size.

## 6. Job coordination

Full state machine in [ADR-0002](../adr/0002-postgres-job-ledger.md). Summary:

- `document_version.status` (user-visible): `queued → extracting → extracted | failed`; `failed → queued` only by retry or recovery.
- `extraction_attempt.state` (internal): `queued → running → succeeded | failed | abandoned`. At most one live (`queued`/`running`) attempt per version (partial unique index).
- Only the version's `current_attempt_id` may write, and only with its `claim_token` while `running`. Values are inserted once, in the success transaction; no delete-then-insert (S2 reviews will reference values).
- Lease 60 s, heartbeat 15 s, LLM timeout 90 s; a heartbeat that updates 0 rows aborts the run. All times from Postgres `now()`.
- An attempt that dies while `running` becomes `abandoned`, and its version `failed` / `interrupted`. This happens at once on SIGTERM (the worker marks it, then publishes), or when the sweeper finds an expired lease after a hard kill. It waits for Resume; nothing restarts it automatically. Permanent errors fail at once.
- `queued` attempts that were never claimed (restart, `FLUSHALL`, Redis down at upload) are re-enqueued automatically by the sweeper.
- Sweeper every 10 s in both server and worker, `FOR UPDATE SKIP LOCKED` + conditional updates, reads only Postgres. It publishes after every transition it makes, so the browser learns of a hard-kill interruption within one lease. Seed inserts rows only; the sweeper enqueues them.

## 7. Schema (S1 DDL; S2 columns listed so S1 needs no rewrite)

- `document(id text pk, type text check, title text, created_at)`: manifest ids for seeds, uuid for uploads.
- `document_version(id uuid pk, document_id fk, number int, status text check (4 values), failure_kind text null, failure_reason text null, parsed_text text null, text_items jsonb null, page_sizes jsonb null, current_attempt_id uuid null, original_filename text, byte_size int, sha256 text, created_at, updated_at indexed, unique(document_id, number))`.
- `version_file(version_id pk fk, bytes bytea)`.
- `extraction_attempt(id uuid pk, version_id fk, attempt_no int, state text check, resumed_from_attempt_id uuid null fk, claim_token uuid null, lease_until timestamptz null, worker_id text null, error_kind text null (a failure kind: interrupted, parse, llm_timeout, llm_error, invalid_output, internal), error text null, prompt text null, raw_response text null, provider text, model text, usage jsonb null, enqueued_at, started_at, finished_at, unique(version_id, attempt_no))` + partial unique index on `(version_id) where state in ('queued','running')`.
- `value(id uuid pk, version_id fk, attempt_id fk, field text, field_type text, value text null, llm_value text null, evidence text null, gap_kind text null, gap_reason text null, ambiguous bool, locations jsonb, unique(version_id, field))`. S2 adds `previous_value_id`, `carry_over`.
- `review` (S2): per O1.

## 8. Tests that must exist (R29)

Integration (Testcontainers Postgres + Redis + emulator; scenarios switched with `PUT /_ai/rules`):

1. Upload returns 201 fast with Redis stopped; the sweeper enqueues once Redis is back.
2. Hard-kill the worker mid-LLM-call (emulator `ttftMs`): the lease expires, the version becomes `failed` / `interrupted` and an event is published. Resume reuses the parsed text and completes.
2a. SIGTERM the worker mid-call: the version becomes `interrupted` at once, not after the lease.
2b. Kill the worker after the LLM response is saved but before persisting: Resume completes **without a second LLM call** (emulator `GET /_ai/calls` count unchanged).
3. `FLUSHALL` during the LLM call: the live worker still commits. `FLUSHALL` between commit and enqueue: the sweeper re-enqueues.
4. Duplicate job delivery and two workers on one version: one attempt wins, one set of values.
5. Hallucinated quote → `evidence_not_verbatim` gap; `median_household_income` → `not_found` gap.
6. Malformed reply → `failed`, raw text stored; retry → `extracted`.
7. Value check on the fixtures: `$5,230.29`, `March 1, 2025`, `twenty-four (24)`, `4.2%`, and decoys (`4` vs `4.2%`).
8. Seed twice: no duplicates, no re-extraction.
9. Retry on an `extracted` version → 409.

Unit (allowed exceptions): normalisation + `normToRaw` round-trip property; strict-schema keyword guard.

E2E (Playwright on compose): sign in, see the three seeded documents reach `extracted`, open one and see values and a gap with its class badge, upload a PDF and watch the status change live, force a failure and retry, `docker compose restart worker` mid-extraction and see **Resume ▶** appear, press it and reach `extracted`, restart the server and see the reconnect banner clear.

S2 adds: v2 upload → exactly `{due_date, total_amount}` pending, three carried over; history queryable.

## 9. Deviations found while building

| Plan said | Built | Why |
|---|---|---|
| An omitted field becomes a `not_returned` gap (§5) | Anthropic's strict schema requires every field, so a reply missing one fails validation as `invalid_output` (retryable). `not_returned` stays for a reused response that lacks a field | The SDK validates the whole object; a partial reply is malformed, not a gap |
| Fallback query covers only watched, non-terminal documents (D18) | One indexed query over every document changed since the last tick, only while a stream is open | Each tab streams every document, so "watched" is all of them; noted as a scale limit in the README |
| `failure_kind` set (§4) | Also used for interruptions (`interrupted`) and parse failures, which drive the `resume` / `upload_new` actions | As planned in D25–D28 |
| Lease expiry tested by waiting | `ledger.sweepExpired(lookaheadSeconds)` moves time explicitly in tests | Repo rule: no fixed sleeps in tests |
| `temperature: 0` (§5) | Not sent | Sonnet 5.5 does not support it; the AI SDK warns it "is not supported by claude-sonnet-5-5 and will be ignored" |
| Better Auth rate limits | E2E signs in once and shares the session | Sign-in is limited to three per ten seconds in production; behind the web proxy every browser shares one IP (README, known limits) |
