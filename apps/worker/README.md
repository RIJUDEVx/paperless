# @paperless/worker

The extraction worker. It takes wake-up jobs from Redis, runs each extraction attempt, and writes the results to Postgres. It is a separate process from the [server](../server/README.md), so an LLM call never delays an upload or a page load, and "kill the worker" means one specific thing.

## How one attempt runs

The job itself only says "look at attempt X". Postgres decides everything else ([ADR-0002](../../docs/adr/0002-postgres-job-ledger.md)). The steps live in `@paperless/jobs` (`runner.ts`, `ledger.ts`, `fence.ts`); the worker wires them to the process.

1. **Claim.** A conditional update moves the attempt from `queued` to `running` and gives it a claim token and a 60-second lease. A duplicate job, or a second worker, claims nothing.
2. **Heartbeat.** Every 15 seconds the lease is renewed. A missed heartbeat is retried on the next tick; the 60-second lease outlasts several of them. If the claim is lost, the run stops and its writes would fail the fence anyway.
3. **Parse.** The PDF is parsed once. The parsed text and page sizes are saved as a checkpoint, so a resumed run doesn't parse again.
4. **Ask the LLM.** The prompt and the raw reply are saved as they are produced. If a complete reply from an earlier, interrupted attempt exists, it is reused and the LLM is not called again.
5. **Check.** Each value's evidence is checked against the version's own parsed text, and the value against its evidence ([ADR-0004](../../docs/adr/0004-evidence-checks.md)). Failures become gaps.
6. **Commit.** Every value is written in one transaction. The transaction first locks the attempt, and it commits only if the attempt is still the version's current attempt and still holds its claim token. A stale worker that wakes up late fails this fence and rolls back.
7. **Publish.** After commit, a small event goes to Redis. The step events (`parsing`, `asking_llm`, `checking`, `saving`) are sent during the run, so the review page can show progress.

If parsing or the LLM fails, the version becomes `failed` with a failure kind and reason, and the browser offers Retry. An LLM reply that doesn't match the schema is a permanent failure. A timeout is retryable.

## Recovery

| What happens | What the worker does |
|---|---|
| `docker compose restart worker` (SIGTERM) | Marks each running attempt `interrupted`, then exits. The browser shows Resume at once. |
| `kill -9`, out of memory, or a crash | Nothing runs on exit. The sweeper, in the server or the worker, sees the lease expire within about 60 seconds and marks the attempt interrupted. |
| Resume | Reuses the parsed text and any saved LLM reply. |
| Retry | Starts a new attempt on the same version. |
| `FLUSHALL` in Redis | Only wake-ups are lost. A running attempt still commits. Queued attempts are re-enqueued from Postgres. |

## Configuration

Declared in the root [.env.schema](../../.env.schema) and resolved by varlock: the shell first, then `.env.local` and `.env`, then the defaults. `pnpm env:check` shows the result, with secrets masked. The ones the worker uses:

| Variable | Default | Use |
|---|---|---|
| `DATABASE_URL` | a local Postgres; none in production | Postgres connection string. In production the worker stops at startup without it. |
| `REDIS_URL` | `redis://localhost:6379` | Queue and live events. |
| `ANTHROPIC_API_KEY` | unset | Use Anthropic. Default model `claude-sonnet-5-5`. |
| `OPENAI_API_KEY` | unset | Use OpenAI. Default model `gpt-6.2-sol`. |
| `OPENCODE_API_KEY` | unset | Use an [OpenCode](https://opencode.ai/docs/console/) pay-as-you-go key. Default model `deepseek-v4.1-flash`; any of its Claude, GPT or open models works, if the workspace allows it. On a Go plan, name models `opencode-go/…`. Free models only answer inside OpenCode. |
| `LLM_EMULATOR` | unset | `true`: use the emulator; an error if a key or `LLM_PROVIDER` is set. `false`: use a real LLM; an error without a key. Unset: the emulator when there is no key. |
| `LLM_PROVIDER` | the first key set, in the order above | `anthropic`, `openai` or `opencode`; an error if it has no key. |
| `LLM_MODEL` | the provider's default | The model to ask. It must support structured output. |
| `ANTHROPIC_BASE_URL`, `OPENAI_BASE_URL`, `OPENCODE_BASE_URL` | the provider's own | For a proxy or a gateway. Compose does not pass these. |
| `AI_BASE_URL` | `http://localhost:4014` | The emulator's origin (compose sets it to `http://ai:4014`). |
| `LLM_TIMEOUT_MS` | `90000` | How long one LLM call may take before it fails as `llm_timeout`. |

A setting of the wrong type, or settings that contradict each other, stop the worker at startup. In compose the `migrate` step checks them first, so `docker compose up` fails with the reason (`docker compose logs migrate`).

The worker logs the provider and model it started with. Each attempt records the provider and model it used, so the version shows which model extracted its values.

Logs are JSON lines on stdout, one object per line: `{"level","service":"worker","message"}`.

## Scripts

Run from the repo root:

| Script | Does |
|---|---|
| `dev` | `node --watch src/main.ts`. |
| `start` | `node src/main.ts`. |
| `test:unit` | Vitest, unit project (none yet). |
| `test:integration` | Vitest. The worker has no integration tests of its own yet; the runner and ledger are tested in `@paperless/jobs` and `@paperless/extraction`. |

## Try it

The emulator answers in milliseconds, so slow it down first. Then upload a PDF, and restart the worker while the page says **Asking the LLM**:

```sh
curl -s localhost:4014/_ai/rules | node -e 'let s="";process.stdin.on("data",(d)=>(s+=d)).on("end",()=>{const c=JSON.parse(s);c.timing={ttftMs:20000,chunkDelayMs:0};process.stdout.write(JSON.stringify(c))})' \
  | curl -s -X PUT localhost:4014/_ai/rules -H 'content-type: application/json' --data @-
docker compose restart worker          # while the upload is extracting
curl -s -X POST localhost:4014/_ai/reset   # back to instant replies
```

The page shows **Resume**. Press it, and extraction continues without parsing the PDF again.

## Layout

```
src/
  main.ts    reads the environment, builds the ledger, queue, publisher, runner and sweeper,
             consumes jobs, and handles SIGTERM and SIGINT
```

The worker is one file on purpose. The logic it runs is in `@paperless/jobs` and `@paperless/extraction`, where it is tested.
