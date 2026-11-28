# Postgres is the job ledger; BullMQ is a wake-up hint

The brief runs `FLUSHALL` on Redis and kills containers mid-extraction. BullMQ keeps job state, locks and stall detection in Redis, so after a flush none of it exists. We therefore keep every fact about extraction in Postgres: the version's status, its extraction attempts, each attempt's lease, and its outcome. A BullMQ job only tells a worker "look at attempt X" (`jobId = attemptId`, `attempts: 1`, `removeOnComplete` and `removeOnFail`). No transition ever reads Redis.

## State machine

The **version status** (`queued`, `extracting`, `extracted`, `failed`) is what users see. The **attempt state** (`queued`, `running`, `succeeded`, `failed`, `abandoned`) is internal. A version has at most one live attempt (partial unique index). Only `document_version.current_attempt_id` may write, and only while holding its `claim_token`.

| Transition | Actor | Guard | Effect (one transaction) |
|---|---|---|---|
| Upload or seed | server / migrate | none | Insert the version (`queued`) and attempt A (`queued`), and point `current_attempt_id` at A. After commit, the server enqueues A with a 500 ms timeout and swallows errors. The seed does not enqueue. |
| Claim | worker | `attempt.state = 'queued'` | Set attempt → `running` with a new `claim_token` and `lease_until = now() + 60 s`. Set version → `extracting` where `current_attempt_id = A`. If no row matches, ack and stop. |
| Heartbeat | worker, every 15 s | token matches and `running` | Extend the lease. If no row matches, abort the LLM call and write nothing more. |
| Record IO | worker | token matches | Store the prompt before the call. Store the raw response after it, including a malformed reply's text. |
| Succeed | worker | token matches, `running`, and version `extracting` with `current_attempt_id = A` | Insert every value, gaps included, exactly once. Set attempt → `succeeded` and version → `extracted`. After commit, publish. |
| Fail | worker | same fence | Set attempt → `failed` with `error_kind` and `error`. Set version → `failed` with its reason. No values are written. After commit, publish. |
| Checkpoint: parse | worker | token matches | Write `parsed_text`, `text_items` and `page_sizes` on the version `WHERE parsed_text IS NULL`. The text is fixed per version, so a later attempt reuses it. |
| Interrupt on shutdown | worker, on SIGTERM | token matches and `running` | Set attempt → `abandoned` (`error_kind = interrupted`) and version → `failed` with `failure_kind = 'interrupted'`. Publish, then exit. Compose gives it `stop_grace_period: 10s`. |
| Interrupt after a hard kill | sweeper | `running` and `lease_until < now()` | Same effect as on shutdown, then publish. |
| Re-enqueue | sweeper | attempt `queued` and `enqueued_at` older than 10 s | `queue.add(jobId = A)` again, then bump `enqueued_at`. |
| Retry or resume | server | version `failed` | Insert a new `queued` attempt with `resumed_from_attempt_id` set to the previous attempt, and set version → `queued`. If no row matches, return 409. |

The sweeper runs every 10 s in both server and worker. It uses `FOR UPDATE SKIP LOCKED` and conditional updates, so any number of instances is safe without electing a leader. Leases and timestamps always come from Postgres `now()`, never from a worker's clock. Transient LLM errors retry inside one attempt (`maxRetries: 2`). Malformed replies and parse errors fail at once as permanent.

## Interrupted attempts wait for the reviewer

Nothing restarts an attempt that died while running. Its version becomes `failed` with `failure_kind = 'interrupted'`, the browser shows **Resume ▶**, and the reviewer decides. The brief accepts "completes or is visibly retryable", and a reviewer who sees the interruption trusts the result more than one who never knew. Attempts that were only `queued` keep being enqueued automatically, because nothing about them failed.

Resuming reuses checkpoints. The parsed text is already on the version. If the previous attempt saved a complete, schema-valid LLM response, the new attempt uses it instead of calling the LLM again; that response stays recorded on the attempt that made the call. Checks, locating and persisting always run again, because they take milliseconds.

## Why each failure ends well

- **Crash between commit and enqueue, or Redis down at upload:** the attempt is `queued` with a stale `enqueued_at`, so the sweeper enqueues it.
- **`docker compose restart` mid-run:** the worker marks the version interrupted on SIGTERM, so the browser shows Resume at once.
- **Worker hard-killed mid-run:** its lease expires within 60 s, the sweeper marks the version interrupted, and the browser shows Resume. The version is never stuck in `extracting`.
- **`FLUSHALL` while a worker runs:** the worker keeps renewing its lease in Postgres and commits normally, and BullMQ's completion error is ignored. Attempts that were only queued are re-enqueued.
- **`FLUSHALL` plus a full restart:** the worker was stopped, so its attempt is interrupted and resumable. Queued attempts are re-enqueued.
- **Duplicate delivery or two workers:** only one claim matches. A zombie that wakes after an interruption or retry fails the token and `current_attempt_id` fence, and its transaction rolls back.
- **One set of values:** values are written only in the fenced success transaction. `unique(version_id, field)` turns any fencing bug into an error, not duplicates.

## Considered options

- **BullMQ retries and stall detection as the source of truth:** these disappear on `FLUSHALL`.
- **Reviving the same attempt on recovery:** a new attempt row keeps each run's prompt and response separate, and lets the fence reject the old run.
- **Recovering interrupted attempts automatically (up to 3 times):** this was the first draft. The user chose to surface interruptions and let the reviewer resume.
- **Delete-then-insert values per run:** in S2, reviews reference values, so deleting them would break append-only history.
