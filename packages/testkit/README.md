# @paperless/testkit

Helpers that start real dependencies for integration tests: Redis in a container, and the AI emulator that stands in for the LLM. The integration tests cross the same seams as the running app, so they use these instead of mocks. The one fake is the LLM, and the emulator is that fake.

## Exports

| Export | Does |
|---|---|
| `startRedis()` | Starts a Redis container and returns a `TestRedis` handle. Stop it in `afterAll`. |
| `startEmulator()` | Builds the emulator image from `docker/ai.Dockerfile`, starts it, and returns an `Emulator`. Each call rebuilds the image, which Docker serves from its cache when nothing changed. |
| `fixture(name)` | The bytes of one sample PDF from `fixtures/documents/`. |
| `fixturesDir`, `repoRoot` | Absolute paths to the fixtures folder and the repo root. |

## The emulator

`startEmulator()` returns:

| Member | Does |
|---|---|
| `origin` | The base URL, without `/v1`. |
| `container` | The started container, if a test needs it. |
| `calls()` | Every request the emulator has answered, oldest first. Each has a `seq`. |
| `setRules(rules, timing?)` | Replaces the scripted replies until `reset()`. `timing.ttftMs` sets the delay before the first token, which is how a test holds a run open long enough to interrupt it. |
| `reset()` | Restores the checked-in rules from `emulate.config.yaml` and clears the recorded calls. |
| `stop()` | Stops the container. |

A rule matches a request by text it contains and returns either an object or text. It can also return an error status, and `times` limits how often it applies:

```ts
await emulator.setRules([
  {
    id: "hallucinated-quote",
    match: { textContains: "Total Due" },
    reply: [{ type: "object", value: { /* a reply whose evidence isn't in the PDF */ } }],
    times: 1,
  },
]);
```

Each test sets the rules it needs and calls `reset()` when it finishes, so no rule leaks into the next test.

## Use in an integration test

```ts
import { startEmulator, startRedis, fixture } from "@paperless/testkit";
import { startTestDatabase } from "@paperless/db/test-database";

// Postgres comes from @paperless/db/test-database; Redis and the emulator from here.
// `fixture("invoice-001.pdf")` returns the sample PDF's bytes.
```

Start the containers in `beforeAll` and stop them in `afterAll`. The Vitest integration tier allows two minutes for that, to cover a cold image pull.

## Notes

- **Docker must be running.** Each helper starts a container, and the emulator image is built the first time.
- **Don't mock Redis or the LLM in other packages.** If a test needs a different LLM answer, add a rule.
- **Postgres isn't here.** Use `@paperless/db/test-database`, which starts its own container.
- **Changing the emulator's image or config** (`docker/ai.Dockerfile`, `emulate.config.yaml`) changes every integration test that uses it. Run `pnpm test:integration` across the repo afterwards.
