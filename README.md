# paperless

A PDF goes in, an LLM extracts the fields its type expects, each with a verbatim quote, and a reviewer approves or corrects every value. When a revised PDF arrives, only what changed comes back for review. This is the Lomi Labs take-home ([brief](https://github.com/Lomi-Labs/take-home-assignment/blob/main/README.md)); terms are in [GLOSSARY.md](./GLOSSARY.md).

## Run it

```sh
docker compose up
```

This starts everything, runs migrations and seeds version 1 of the three sample documents. No `.env` is needed.

**By default the LLM is an [emulator](https://emulate.dev/docs/ai)** with scripted replies for the sample PDFs, so the stack runs offline. Any other PDF fails visibly. For real extraction, create a `.env` (git-ignored), then `docker compose up`:

```sh
LLM_EMULATOR=false
OPENCODE_API_KEY=...   # or ANTHROPIC_API_KEY, or OPENAI_API_KEY
```

With a key the real LLM is used, without one the emulator. `LLM_EMULATOR=true` or `false` says which you mean: if it contradicts the keys, `docker compose up` stops and says why. `LLM_PROVIDER` picks among several keys and `LLM_MODEL` another model ([settings](./apps/worker/README.md#configuration)). Every setting is declared, typed and documented in [.env.schema](./.env.schema), which [varlock](https://varlock.dev) checks at startup; `pnpm env:check` shows what resolves.

What to click first:

1. Open <http://localhost:3001> and press **Sign in** (the demo reviewer is prefilled).
2. Open the **market report**. The PDF highlights the selected value's evidence, and `median_household_income` is a gap with its reason.
3. Open the **invoice** and review its values (`A` approves, `C` corrects, `J`/`K` move).
4. Press **Upload new version** and choose `fixtures/documents/invoice-001.v2.pdf`. Only the due date and total wait for review, each beside its previous value and review; the other three are **carried over**.
5. Press **Version 2 of 2** to open version 1 as it was, with its own PDF, values and reviews.

To interrupt an extraction and press **Resume**, see [apps/worker](./apps/worker/README.md#try-it). For `curl` (sign in, then send a bearer token) and every endpoint, see [apps/server](./apps/server/README.md#api).

Development: `pnpm install`, then `pnpm check`, `pnpm test` and `pnpm test:e2e` (the tests need Docker).

## Layout

```
apps/web             TanStack Start review UI; proxies /api to the server
apps/server          Hono API, sign-in, live updates, migrate and seed
apps/worker          runs extraction attempts from the queue
apps/e2e             Playwright against docker compose
packages/extraction  PDF → LLM → evidence checks; no database, no queue
packages/jobs        the Postgres job ledger, its Redis queue, and carry-over
packages/db          Drizzle schema and migrations
packages/auth, ui, testkit, config
```

Packages split by what changes for different reasons. `extraction` stays put when the queue or database changes. `jobs` holds every rule about who may write what, so server and worker can't drift apart. Server and worker are separate processes, so an upload never waits behind an LLM call. Each has its own README.

## Schema

```
document → document_version → value → review
                ├─ version_file         the PDF bytes
                └─ extraction_attempt   one per run: state, lease, prompt, raw response
```

- **`document_version`**: one row per PDF, with its status and its own parsed text, written once. Version N's evidence is always checked against version N's text.
- **`value`**: one row per field per version (`unique(version_id, field)`), either data with evidence or a gap with a reason. It links the same field in the previous extracted version and says whether it changed.
- **`review`**: append-only; the latest is current. A correction sits beside the extracted value, so evidence always matches what was extracted. A carried-over review is a new row pointing at the one it copies. Earlier versions are never touched.

## How extraction is coordinated

**Postgres holds every fact; Redis only wakes workers up** ([ADR-0002](./docs/adr/0002-postgres-job-ledger.md)). A BullMQ job just says "look at attempt X".

1. An upload writes the version, file and a `queued` attempt in one transaction, then enqueues with a 500 ms cap.
2. A worker claims the attempt with a conditional update and renews a 60 s lease.
3. Parsed text and the LLM reply are saved as checkpoints.
4. All values commit in one transaction, only if the worker still holds the claim. A late or duplicate run writes nothing.

| What fails | Result |
|---|---|
| Parse or LLM error | `failed` with its reason. **Retry** runs it again; an unreadable PDF also offers a new upload. |
| Worker restarted | Marked interrupted at once; **Resume** reuses the checkpoints. |
| `kill -9`, or the whole stack restarted | A sweeper finds the expired lease within about a minute; then **Resume**. |
| `FLUSHALL` | Only wake-ups are lost. The sweeper re-enqueues from Postgres. |
| Redis down | Uploads still succeed and are enqueued when it is back. |

## Decisions the brief left open

| Decision | Choice and why |
|---|---|
| What "unchanged" means | Same value, **and** the same evidence: the quotes match, or each stands in both versions' text, so a model quoting more or less of an unchanged passage doesn't reopen a review. Never position: the revised invoice moves every line. [ADR-0005](./docs/adr/0005-carry-over-by-evidence-and-value.md), [ADR-0006](./docs/adr/0006-unchanged-evidence-and-values-as-printed.md) |
| Evidence | The quote must appear in the version's text, and the value must be readable from the quote. Anything else is a gap. [ADR-0004](./docs/adr/0004-evidence-checks.md) |
| Correction | Beside the value, so stored values keep their evidence. |
| New version while extracting | Rejected with 409: versions never mix, and nothing is compared with an unfinished one. |
| Earlier versions | Readable in the UI and API, not reviewable: their reviews are history. |
| Poll, stream or refresh | Server-sent events, because status changes while a reviewer watches. Redis pushes; Postgres is the fallback. [ADR-0001](./docs/adr/0001-sse-redis-push-postgres-fallback.md) |
| Crash recovery | Shown as interrupted and resumed on request, so the reviewer sees what happened. |
| Parsed text and PDFs | Both stored in Postgres: one system of record. [ADR-0003](./docs/adr/0003-pdf-bytes-in-postgres.md) |
| Sign-in | Every review records who made it, so the API needs a reviewer. |
| LLM provider | Anthropic, OpenAI or OpenCode by key, the emulator without one; settings that contradict each other stop the start. [ADR-0007](./docs/adr/0007-llm-settings-must-agree.md) |
| Hono | A typed client shared with the UI: a changed route breaks `pnpm check`. |

## Cut, and next

- **No evals against a real model.** Tests use the emulator. The four samples were also run by hand with DeepSeek (`deepseek-v4.1-flash`): every value was correct, and the revised invoice left exactly two to review in 12 of 12 runs. Anthropic and OpenAI models have not been run. Golden evals come first.
- **Not deployed.**
- **No full review history in the UI**; the API returns every review.
- **CI runs only the e2e suite, by hand.** `check` and `test` should run on every pull request.

The rest is in [docs/enhancements.md](./docs/enhancements.md).

## At 10,000 documents

- Move PDFs to object storage; keep the key on the version.
- Paginate the list, and stream only the documents on screen.
- Batch and cap the sweeper.
- Route models by measured cost and accuracy; each attempt already stores its token usage.
- Set retention and redaction for stored prompts and replies, which contain client text.

## License

[Apache 2.0](./LICENSE), for this project's code; `fixtures/` came with the brief. Not open to outside contributions.
