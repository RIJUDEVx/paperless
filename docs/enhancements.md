# Enhancements beyond the brief

The core requirements are the brief's (R1–R34). Everything here goes beyond what the brief asks for. Core work comes first: if time runs short, these get cut before any R-row does. R, D and § numbers refer to the build plan, which is in the git history (`docs/plan/slice-1.md`).

## Built in slice 1 (decided, beyond the brief's minimum)

| Enhancement | Why | Where |
|---|---|---|
| SSE live status with Redis push and Postgres fallback | The brief allows polling; push makes status changes visible at once and survives restarts | [ADR-0001](./adr/0001-sse-redis-push-postgres-fallback.md) |
| Live sub-steps while extracting (parsing, asking the LLM, checking evidence, saving) | Shows where an attempt is; lives in Redis only | ADR-0001 |
| Interruptions reported to the browser, plus **Resume ▶** from checkpoints | The brief only needs "visibly retryable". Here the reviewer sees the crash at once (SIGTERM) or within one lease (hard kill), and resuming skips the LLM call when its response was already saved | [ADR-0002](./adr/0002-postgres-job-ledger.md), plan D25–D27 |
| Reconnect banner when the server connection drops | Tells the reviewer the screen may be stale until the stream reconnects | plan D26 |
| Gap classes (absent / unproven / unanswered) | Tells the reviewer what kind of attention a gap needs | plan D24 |
| Value check: a value must be readable from its own evidence | The brief requires only the verbatim check; this enforces "never calculate" and catches some decoys | [ADR-0004](./adr/0004-evidence-checks.md) |
| Ambiguous-evidence flag with up to five locations stored | Puts values whose quote matches in several places in front of the reviewer | ADR-0004 |
| Evidence locations (character ranges + per-line boxes as page fractions) | Groundwork for highlighting evidence on the rendered PDF | plan §5 |
| Better Auth with a seeded demo reviewer and a bearer token for curl | The brief has no auth | plan D3 |
| Typed `hc` client from the server's routes | A changed route fails `pnpm check` | plan D4 |
| AI emulator (`emulate`) with scripted fixture, hallucinated-quote, malformed-reply, slow and 5xx scenarios | Deterministic, free, offline tests of every failure path | plan D11 |
| Playwright e2e tier against the full compose stack | Proves the reviewer's experience, not just the API | plan D12 |
| Dot Matrix loaders | Status display | plan D5 |
| Attempt metadata per version (state, model, provider, timings, error kind, token usage) | Makes R17 inspectable and supports the 10,000-document cost note | plan §4, §7 |

## Built after slice 2 (the production UI pass)

| Enhancement | Why | Where |
|---|---|---|
| The version's PDF beside its values, with the selected value's evidence highlighted | The reviewer checks a value against the page itself, not only the quote | `pdf-viewer.tsx`, pdf.js, the stored boxes |
| Keyboard review: `J`/`K` move, `A` approve, `C` correct, `Esc` cancel; the next pending value is selected after each review | Reviewing five values takes five keystrokes | `value-list.tsx` |
| Drag-and-drop upload with the type guessed from the file name, and client-side PDF and size checks | Fewer steps, and a wrong file is caught before it is sent | `upload-form.tsx` |
| Document list filters (needs review, in progress, failed, reviewed) with counts, review progress bars, and a first-run empty state | Attention first, and a new reviewer knows what to do | `document-list.tsx` |
| Sign-in page that shows what the review screen does, with the sample invoice | A first-time visitor understands the product before signing in | `sign-in-form.tsx` |
| Earlier versions open in the UI, read-only, at a linkable URL | The brief only needs them queryable; a reviewer can now see what was approved before | `components/version/` |
| Retry for an unreadable PDF, beside uploading a new one | A parse failure is retryable from the page, not only the API | `failed-panel.tsx` |
| Anthropic, OpenAI and OpenCode, with settings that must agree | One key is enough, and a mismatch stops at once with its reason | [ADR-0007](./adr/0007-llm-settings-must-agree.md) |
| Every setting in one schema, checked at startup | A typo fails by name instead of misbehaving later | `.env.schema`, varlock |
| Carry-over that survives a real model quoting or capitalising differently | Exactly the changed values come back | [ADR-0006](./adr/0006-unchanged-evidence-and-values-as-printed.md) |

## Planned next (TODO, in rough priority)

1. **Attempt history panel** per version: prompt, raw response, timings, model, error. Debugging without a database client.
2. **Value filters** on the review screen: ambiguous, gaps, changed since the previous version.
3. **Same-hash version dedupe**: a double-submitted identical PDF returns the existing version instead of creating v3. Plus an optional `Idempotency-Key` header on uploads.
4. **Golden evals (`pnpm eval`)**, run against real providers and never in CI. Per-field accuracy, correct gaps, decoys passed over, cost and latency per configuration (Claude, GPT and DeepSeek, and a cheap model escalating to a stronger one), on the four fixtures plus altered copies (a value removed, a decoy added). Includes R22's exact two-field re-review. Results go into the README.
5. **System One models** (Jev via TypeSafe; the emulator already speaks its `/v1/systemone` route):
   - *Evidence check:* a yes/no question per kept value ("does this evidence state field F = V?") to catch a real quote attached to the wrong field. Its probability also orders the review queue.
   - *Document type classification:* a choice question over the three types, to suggest or check the uploader's pick.
6. **PDF bytes to object storage** (S3 or R2). Trigger and scope in [ADR-0003](./adr/0003-pdf-bytes-in-postgres.md).
7. **Prompt and schema versioning**, so each attempt records which prompt version produced it, plus **prompt caching** on the static instruction prefix.
8. **Retention and redaction** for stored prompts and responses, which contain client document text.
9. **Prompt-injection hardening** beyond delimiting: test documents that contain instructions.
10. **Review follow-ups** declined during the slice-1 review as out of scope:
    - store the true match count of ambiguous evidence (the UI shows at most 5)
    - a unit test for the live store's reconnect reducer
    - move upload validation out of the route into a module testable without HTTP
    - NFKC over code-point runs, so decomposed (NFD) PDF text matches composed quotes
11. **`GET /healthz`** reporting Postgres, Redis and LLM reachability. **Pagination** for `GET /documents`.
12. **Deployment** with a public link (optional in the brief).

## Notes for the README's 10,000-document section

- PDF bytes move to object storage. Parsed text stays in Postgres, or moves to object storage with a hash.
- The sweeper's queries need the partial indexes it already uses. Sweep in batches.
- SSE fan-out moves to Postgres `LISTEN/NOTIFY` or a dedicated event service. List pages paginate and stream only visible documents.
- Per-document cost tracking from `usage`, with model routing decided by the eval results, not by assumption.
