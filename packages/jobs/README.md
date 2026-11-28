# @paperless/jobs

The rules for who may write what, and when. Postgres is the job ledger. Redis only wakes workers up and carries live events, so losing Redis never loses a value. The [server](../../apps/server/README.md) and the [worker](../../apps/worker/README.md) both import this package, so they can't disagree about a state change.

Read [ADR-0002](../../docs/adr/0002-postgres-job-ledger.md) first. It explains why there is a ledger at all.

## The states

An **attempt** is one run of extraction against a version. It has its own state:

```
queued ──claim──▶ running ──succeed──▶ succeeded
   ▲                 │
   │                 ├──fail──────────▶ failed
   │                 │
   │                 └──interrupt / lease expired──▶ abandoned
   │
   └── retry or resume (a new attempt on the same version)
```

A **version** has the status the browser shows: `queued`, `extracting`, `extracted` or `failed`. It follows its current attempt. Each version points at one attempt (`current_attempt_id`), and only that attempt can write.

Rules that hold on every path:

- At most one live attempt per version. A partial unique index enforces it.
- A version is never left in `extracting` without a running attempt. The sweeper repairs it.
- Values are written once per version. Running the same version twice gives the same set of values, not a second set.

## Parts

| Module | Role |
|---|---|
| `ledger.ts` | Every write to attempts and versions: `markEnqueued`, `claim`, `heartbeat`, `loadInput`, `saveParsed`, `recordPrompt`, `recordResponse`, `succeed`, `fail`, `interrupt`, `sweepExpired`, `staleQueued`, `retry`. |
| `fence.ts` | The fence. `lockHeld` locks the attempt row and checks the claim token, inside the same transaction as the write. `abandon` marks attempts abandoned and their versions failed. |
| `runner.ts` | Runs one claimed attempt: claim, heartbeat, parse, ask, check, commit, publish. `interruptAll` marks the worker's running attempts interrupted on shutdown. |
| `queue.ts` | BullMQ queue (`createQueue`) and consumer (`createConsumer`). Jobs have one attempt, no retries and no kept history. |
| `sweeper.ts` | `createSweeper`: every 10 seconds, marks expired leases interrupted, re-enqueues queued attempts that are stale, and publishes what changed. |
| `events.ts` | `createPublisher`, the channel name, and `parseEvent`. |
| `carry-over.ts` | `matchPrevious` decides whether a value in a new version matches the previous one. `carryReviews` copies unchanged reviews forward. |
| `uploads.ts` | `createUploads`: writes a new document, or a new version, with its file and queued attempt in one transaction. |
| `index.ts` | The public exports. |

## The timings

| What | Value | Where |
|---|---|---|
| Lease | 60 seconds | `createLedger`, `leaseSeconds` (default 60). |
| Heartbeat | every 15 seconds | `runner.ts`. |
| Sweeper | every 10 seconds | `sweeper.ts`, `intervalMs` option. |
| Live-update fallback query | every 15 seconds while Redis is healthy, every 2 seconds when it isn't | `apps/server/src/hub.ts`. |
| Enqueue on upload | 500 ms cap | `apps/server`: Redis can be down without the upload waiting. |

## Events

Redis channel `paperless:events`. Every event is small and says only what changed:

- `status`: a version's status changed. `documentId`, `versionId`, `status`.
- `step`: the running attempt's step. `documentId`, `versionId`, `step` (`parsing`, `asking_llm`, `checking`, `saving`).

`parseEvent` checks the shape and returns `null` for anything else. Publishing is fire-and-forget, with a 500 ms timeout. The server reads the truth from Postgres before it pushes anything, so a lost event only delays a screen.

## Carry-over

When a revised version is extracted, each value is compared with the same field in the newest earlier extracted version.

- **Same value and unchanged evidence** (the quotes match, or each stands in both versions' text): the review is copied to the new value as a new review row that points at the original (`carried_from_review_id`). The value shows "carried over".
- **Different**: the value is pending review, with its previous value shown beside it.

`matchPrevious` makes that decision from the two values and the two versions' texts; `carryReviews` writes it in the same transaction as the new values. See [ADR-0005](../../docs/adr/0005-carry-over-by-evidence-and-value.md) and [ADR-0006](../../docs/adr/0006-unchanged-evidence-and-values-as-printed.md).

## Tests

Run from the repo root: `pnpm test:unit`, `pnpm test:integration`.

### Unit: `src/carry-over.unit.test.ts`

| Test | What it guards |
|---|---|
| marks same or different evidence and values as changed or not (×4) | Equal evidence with another value is a change, and so is an equal value whose quotes are in neither other text. |
| marks a gap whose kind changed as changed, and an identical gap as unchanged | A gap carried into a new version is compared by its kind, so a changed gap is shown for review. |
| has nothing to compare for a first version | Version 1 has no previous values, so nothing is carried over. |

### Integration: `test/ledger.integration.test.ts`

These use real Postgres and Redis containers. Time is moved through the seams (such as `sweepExpired`), not by sleeping.

| Test | What it guards |
|---|---|
| extracts an uploaded version once, writing every field | The happy path writes each field once. |
| gives an attempt to exactly one of two workers, so values are written once | Two workers racing for one attempt: one claims it, and the values are written once. |
| enqueues later an upload made while Redis was unreachable | An upload during a Redis outage is kept in Postgres and enqueued later. |
| re-enqueues an attempt whose job FLUSHALL erased before any worker took it | `FLUSHALL` before pickup loses no work: the sweeper re-enqueues from Postgres. |
| lets a worker that was mid-call when FLUSHALL ran still commit its values | `FLUSHALL` during a run loses nothing: the running worker still commits. |
| marks a hard-killed attempt interrupted when its lease expires, and resume reuses the parsed text | A killed worker is detected by its expired lease, and resume skips the parse. |
| marks a run interrupted at once on SIGTERM | A clean shutdown marks the run interrupted immediately, without waiting for the lease. |
| resumes without a second LLM call when the response was saved before the crash | A saved reply is reused on resume, and keeps the model that gave it even if another is configured by then. |
| fails a malformed reply, keeping its raw text, and a retry then succeeds | A failure keeps the raw text, and a retry of the same version succeeds. |
| refuses to retry a version that is not failed | Retry is only for failed versions. |

## Changing the rules

These rules are the reason the apps can't drift apart. Before you change one:

1. Check it against the invariants in the [root CLAUDE.md](../../CLAUDE.md#invariants).
2. Add or change the integration test that proves it, first.
3. If the change alters a decision in an ADR, write a new ADR rather than editing the old one.
