# @paperless/server

The Hono API that the web app and curl use. It handles sign-in, uploads, reads, reviews and the live event stream. It never calls the LLM. An upload returns as soon as its rows are written; the [worker](../worker/README.md) does the extraction.

## Responsibilities

- **Sessions.** Better Auth is mounted at `/api/auth/*` (from [`@paperless/auth`](../../packages/auth/README.md)). Every other route passes `requireReviewer` (`src/require-reviewer.ts`), which accepts a session cookie or `Authorization: Bearer <token>`. A request without a session gets 401.
- **Uploads** (`src/routes/documents.ts`). Checks the multipart body, the file (at most 10 MB, `MAX_UPLOAD_BYTES`) and the `%PDF-` signature before anything is stored. Then it writes the document, version, file and a queued attempt in one transaction (`@paperless/jobs` uploads). Retry, resume and "upload new version" use the same route file.
- **Reads** (`src/routes/reads.ts`, `src/read-model.ts`). Lists documents, returns one document with its current version and values, progress counts, version history, one version's detail, and the PDF bytes for the viewer (`/versions/:id/pdf`).
- **Reviews** (`src/routes/values.ts`, `src/reviews.ts`). See the rules below.
- **Live updates** (`src/hub.ts`, `src/routes/events.ts`). See below.
- **Sweeper.** `main.ts` starts the sweeper from `@paperless/jobs`, which runs every 10 seconds. It recovers expired leases and re-enqueues queued work, so the server also heals the stack after a Redis outage.
- **Typed client** (`src/client.ts`). `createClient` and the response types, exported as `@paperless/server/client`. The web app imports these, so a route change that the web app doesn't match fails `pnpm check`.

## API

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

## Review rules

The rules live here so that every client gets them, not just the browser.

1. **Verdict.** `{"verdict":"approve"}` or `{"verdict":"correct","value":"…","note":"…"}`. A correction without a value is a 400.
2. **Canonical form.** A correction is canonicalised with the field's type (`canonicalize` from `@paperless/extraction`). `$5,300` is stored as `5300.00`.
3. **Approval when unchanged.** A correction equal to the extracted value is stored as an approval.
4. **No-op repeats.** If the verdict, corrected value and note equal the latest review of that value, nothing is inserted. The response is 200 with `"recorded": false`. A new review is 201.
5. **Only the current version.** Values of an older version, or of a version that isn't extracted, are 409. An unknown value id is 404.

The response always says which verdict was stored (`approved` or `corrected`), so a client can explain the outcome.

## Live updates

`hub.ts` holds one Redis subscriber per process and fans messages out in memory to every open stream. A Redis message only says what changed. The hub then reads the full document summary from Postgres and sends that. The browser never trusts the raw event.

- Changes are coalesced: a burst of events becomes one read per document.
- Each stream starts with a snapshot, so a reconnect cannot miss state.
- Every 15 seconds while Redis is healthy, and every 2 seconds while it is down, the hub runs a fallback query for changes since the last check. It only runs while a stream is open. A document is sent again only if its summary changed.

See [ADR-0001](../../docs/adr/0001-sse-redis-push-postgres-fallback.md).

## Configuration

Declared in the root [.env.schema](../../.env.schema), resolved by varlock, and read in `src/config.ts`. `pnpm env:check` shows what resolves:

| Variable | Default | Use |
|---|---|---|
| `DATABASE_URL` | a local Postgres; none in production | Postgres connection string. |
| `REDIS_URL` | `redis://localhost:6379` | Redis for wake-ups and live events. |
| `PORT` | `3000` | HTTP port. |
| `HOST` | `0.0.0.0` | Bind address. |
| `BETTER_AUTH_SECRET` | a dev value | Signing secret, at least 32 characters. Set your own outside local development. |
| `BETTER_AUTH_URL` | `http://localhost:3001` | The public origin reviewers sign in on. |
| `TRUSTED_ORIGINS` | `http://localhost:3000` | Extra comma-separated origins allowed to call auth and the API. |
| `DEMO_REVIEWER_EMAIL` | `reviewer@paperless.local` | Used by the seed. |
| `DEMO_REVIEWER_PASSWORD` | `paperless-review` | Used by the seed. |

## Commands

- `src/bin/migrate-and-seed.ts` (`node apps/server/src/bin/migrate-and-seed.ts`) checks the LLM settings ([ADR-0007](../../docs/adr/0007-llm-settings-must-agree.md)), runs the migrations, then seeds version 1 of each fixture document and the demo reviewer. It is safe to run again: existing documents and the reviewer are left alone. The compose `migrate` service runs it on every `up`.

Run from the repo root:

| Script | Does |
|---|---|
| `dev` | `node --watch src/main.ts`. |
| `start` | `node src/main.ts`. |
| `migrate` | The command above. |
| `test:unit` | Vitest, unit project. |
| `test:integration` | Vitest against real Postgres and Redis containers in `test/`. Needs Docker. |

## Layout

```
src/
  main.ts            process entry: config, services, sweeper, HTTP server
  app.ts             the Hono app, its auth middleware and route mounting (AppType)
  services.ts        builds the database, auth, ledger, queue, publisher, read model, reviews and hub
  context.ts         the Deps and AppEnv types
  config.ts          environment schema
  require-reviewer.ts
  routes/            documents, reads, values, events
  read-model.ts      queries behind the reads and the hub
  views.ts           document and version response shapes
  value-views.ts     value and review response shapes
  reviews.ts         review input, the review rules, persistence
  hub.ts             Redis subscriber, fan-out, fallback query
  client.ts          typed client for the web app
  bin/               migrate-and-seed
test/
  harness.ts         starts the containers and builds the app for tests
  sse.ts             helper that reads server-sent events
  *.integration.test.ts
```

## Tests

All three files are integration tests (`pnpm test:integration`). They start Postgres and Redis in containers, and the AI emulator where extraction runs. Each test name below is the sentence the test asserts.

### `test/api.integration.test.ts`: the public API

| Describe block | Test | What it asserts |
|---|---|---|
| the API › auth | rejects a request without a session | A request with no session gets 401. |
| | refuses public sign-up | Creating an account through Better Auth is refused. |
| | answers 404, not 500, for a version id that is not a uuid | A malformed id is a client error, not a crash. |
| | accepts the bearer token from a curl sign-in | The token from `sign-in/email` works in `Authorization: Bearer`. |
| POST /documents | answers 201 queued before any LLM call | The response is `queued`, and the emulator's call count is unchanged. |
| | names the document after the file unless a title is given | The title defaults to the file name without `.pdf`. |
| | rejects a missing file with 400 | No file in the form is 400. |
| | rejects an unknown document type with 422 | A type outside `invoice`, `lease` and `market_report` is 422. |
| | rejects a file that is not a PDF with 415 | The `%PDF-` signature is checked, not the file name. |
| | rejects a file over 10 MB with 413 | A body one byte over the limit is 413. |
| GET /documents/:id | shows a queued version with no values, then every value with evidence and gaps by class | Values appear once extracted; gaps carry their class. |
| | offers retry for a failed version, and refuses to retry an extracted one | `action` is `retry` when failed; retry on an extracted version is refused. |
| | offers resume for an interrupted version | An interrupted run has `action` `resume`. |
| | answers 404 for an unknown document | An unknown document id is 404. |
| version history | lists a document's versions and serves each version's own PDF | Both versions are listed; each PDF is served from its own version. |
| reviewing gaps | approves a gap as confirmed absent, and corrects another with the value the document lacks | Approving a gap records it as confirmed absent; a correction can give a value to a gap. |
| reviews that change nothing | records a correction to the extracted value itself as an approval | A correction equal to the extracted value is stored as `approved`. |
| | stores a correction in the field's canonical form | `$5,300` is stored as `5300.00`. |
| | does not add a second, identical review to the value's history | A repeat returns 200 with `recorded: false`, and the history keeps one review. |
| GET /documents/:id/progress | counts every extracted value as pending and gaps by class | Progress counts are correct before any review. |
| GET /events | sends a snapshot on connect, then each change pushed through Redis | The first message is a snapshot; a later status change arrives. |
| live updates with Redis down | still accepts an upload, and the stream still sees changes through the Postgres fallback | With Redis stopped, uploads succeed and the stream still delivers changes. |

### `test/revisions.integration.test.ts`: a revised version

| Describe block | Test | What it asserts |
|---|---|---|
| a revised version | leaves exactly the due date and the total pending, each beside its previous value and review | Only the changed values are pending; each keeps its previous value. |
| | carries the other three reviews over, corrections included | Unchanged values keep their review, including a correction. |
| | counts review progress as a partition | Pending, approved, corrected and carried over add up to the total. |
| | keeps version 1, its values, its reviews and its own parsed text queryable | Earlier versions remain fully readable after a new one exists. |
| | refuses a review of a value from an earlier version | Only the current version's values can be reviewed. |
| | refuses a correction without a value | A correction with no value is 400. |
| | approves a pending value, which then counts as approved | An approval moves a value from pending to approved. |
| | refuses to retry a failed earlier version once a newer one exists | Retry applies only to the latest version. |
| | refuses a new version while the current one is still extracting | Uploading a new version during extraction is 409. |
| a new version that quotes a different passage for an unchanged value | sends the value back to pending, beside its previous value and review | When the evidence changes, the value is not carried over, even if the value is the same. |
| a new version that quotes less of the same unchanged passage | carries the review over, whichever version quoted more (×2) | A model quoting more or less of an unchanged passage doesn't reopen a review, and exactly the two changed values stay pending. |

### `test/seed.integration.test.ts`: migrate and seed

| Test | What it asserts |
|---|---|
| seeds version 1 of the three fixture documents and the demo reviewer | The database holds exactly 3 documents, 3 versions, 3 attempts and 1 user. |
| changes nothing on a second run | The second run prints "already seeded", and the counts are unchanged. |
| refuses a mistyped or contradictory setting by name, never printing a key | A bad value, two settings that contradict each other, or no database stops the command, names the setting, and shows no key. |

### Shared helpers

- `test/harness.ts`: `startServer()` starts Postgres, Redis and the emulator, builds the app from the same services `main.ts` uses, and returns a handle with `call()` and the emulator. It also has `pdfForm()`, which builds an upload body, and the demo reviewer's credentials.
- `test/sse.ts`: `streamMessages()` parses a server-sent events body into typed messages, so the `/events` tests wait for a message instead of sleeping.

## Related

- [ADR-0001](../../docs/adr/0001-sse-redis-push-postgres-fallback.md): live updates.
- [ADR-0002](../../docs/adr/0002-postgres-job-ledger.md): the job ledger shared with the worker.
- [ADR-0005](../../docs/adr/0005-carry-over-by-evidence-and-value.md): carry-over, which the review route triggers through `@paperless/jobs`.
