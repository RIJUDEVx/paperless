# @paperless/e2e

Playwright tests for what a reviewer sees, run against the real `docker compose` stack. Nothing is mocked. Some tests stop or restart containers, because recovery is part of what they check.

## Running

From the repo root:

```sh
pnpm test:e2e
```

The script runs `docker compose up --build --wait web worker`, which brings up everything the web app needs, and then starts Playwright. It sets `LLM_EMULATOR=true` and clears the API keys, so one in your shell is never used. Docker must be running. Turbo doesn't cache this task, because the stack's state is part of the result.

Results:

- The list reporter prints each test to the terminal.
- An HTML report is written to `playwright-report/`. Open it with `pnpm exec playwright show-report` from this directory.
- A screenshot is taken for every test, and a trace is kept for each failed test (`test-results/`).
- Some tests save a named screenshot of the state they check, for example `test-results/market-report-detail.png`, `test-results/failed.png`, `test-results/interrupted.png`, and `test-results/revised-invoice.png`.

In CI, the **End-to-end** workflow (`.github/workflows/e2e.yml`) runs the same command. It is started by hand, and it uploads the report as an artifact.

## Configuration

`playwright.config.ts`:

- **One worker, tests run in order.** Tests restart containers, so they can't run in parallel.
- **Base URL** is `E2E_BASE_URL`, or `http://localhost:3001`.
- **Timeouts.** 90 seconds per test; 20 seconds for each `expect`. Extraction and restarts take time.
- **Browser.** Desktop Chrome only.
- **Session.** Every test starts signed in, from the state saved by `global-setup`.

Environment variables used by the helpers, declared in the root [.env.schema](../../.env.schema):

| Variable | Default | Use |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:3001` | The web app. |
| `E2E_EMULATOR_URL` | `http://localhost:4014` | The AI emulator, for scripted replies. |

## The tests

There are eight tests in two files. Each one below lists what it does and what it asserts.

### `test/review.e2e.test.ts`: eight tests

**1. The three seeded documents are extracted, with values beside their evidence and gaps by class.**
- Signs in and reads the document list.
- Checks that the invoice, the lease excerpt and the market report each show **extracted** in their row. The check looks only at visible badges, because the mobile layout keeps a hidden copy.
- Opens the market report.
- Checks that the evidence sentence "The overall vacancy rate declined to 4.2%" is on the page.
- Checks that the median household income line is a listitem labelled with that field, and that it reads **Gap · absent**. The report never states the figure, so this is a gap of the absent class.
- Saves `market-report-detail.png`.

**2. An upload shows its status live until its values appear.**
- Uploads `lease-excerpt-001.pdf` as a Lease, through the upload form.
- Checks that the tenant's name "Dana Okafor" appears, and that the status reads **extracted**.
- Saves `lease-uploaded.png`.

**3. A failed extraction shows its reason, and Retry extracts it.**
- Sets an emulator rule: any request that quotes "Dana Okafor" gets the reply `no`, which is not valid output. The extraction therefore fails.
- Uploads the lease.
- Checks that the failure panel, **Extraction failed**, is visible. Saves `failed.png`.
- Resets the emulator to its normal replies, then presses **Retry**.
- Checks that the version reaches **extracted**.

**4. A PDF that cannot be read fails with its reason, and can be retried.**

- Uploads a file with a PDF signature and nothing readable after it.
- The page shows the reason, **Retry** and a link to upload a new document. Retry is accepted, and the same file fails the same way again.

**5. Restarting the worker mid-extraction offers Resume, which completes it.**
- Sets an emulator rule that holds the reply for 30 seconds (`ttftMs`), so the extraction stays in the LLM step.
- Uploads the lease, then waits for the progress list to show **Asking the LLM** as the current step (`aria-current="step"`).
- Restarts the `worker` container. The worker's SIGTERM handler marks the run interrupted.
- Checks that **Resume** appears, and saves `interrupted.png`.
- Resets the emulator, then presses **Resume**.
- Checks that the version reaches **extracted**. Resume reuses the saved parse, so the PDF is not parsed again.

**6. Restarting the server shows the reconnect notice until the stream is back.**
- Restarts the `server` container.
- Checks that the notice "Connection to the server lost" appears.
- Checks that the notice goes away within 60 seconds, when the stream reconnects.

**7. Live updates come back after the server has been down long enough for the stream to give up.**
- Stops the `server` container, and waits for the response from `/api/events` with status 503. The browser's event stream has been refused.
- Checks that the notice is visible.
- Starts the server again.
- Checks that the notice goes away within 60 seconds. The stream must reconnect by itself, without a page reload.

**8. The list keeps its filter, sort and scroll, and a document its selected value, across a round trip.**
- Selects the **Needs review** filter, and sorts by **Document**.
- Scrolls the market report into view, and records the scroll position.
- Opens the market report, and checks that the selected value is "Report quarter" with the state **pending**.
- Presses `J`, and checks that the selection moves to "Market area".
- Goes back to the list through the breadcrumb.
- Checks that the filter is still selected, the sort header is still ascending on Document, and the scroll position is the same.
- Goes back in the browser history, and checks that the market report opens with "Market area" still selected.

### `test/new-version.e2e.test.ts`: one test

**9. After a revised invoice, only the due date and total wait for review; the rest carry over.** This is the brief's re-extraction scenario, end to end.
- Signs in, and uploads `invoice-001.pdf` as an Invoice.
- Checks that the document shows **5 pending review**.
- Approves the invoice number, issue date, due date and total amount, checking after each one that the card reads **approved**.
- Corrects the vendor name to "Meridian Office Supplies LLC", with the note "Title case", and checks that the card is labelled **Vendor name, corrected** and shows the quote "Title case".
- Checks that the page reads **All values reviewed**.
- Uploads `invoice-001.v2.pdf` through the **New version** input.
- Checks that the document now shows **2 pending review** and **Version 2 of 2**.
- Checks that the due date reads **pending**, with "Changed from 2025-10-14 · approved", and that the total reads **pending**, with "Changed from 5230.29 · approved".
- Checks that the vendor name still reads "Meridian Office Supplies LLC", is **carried over**, and keeps the quote "Title case".
- Checks that the invoice number and issue date are **carried over**.
- Then opens version 1 from the version menu: its own values, reviews and PDF, read-only, still there after a reload.
- Saves `revised-invoice.png` and `earlier-version.png`.

## Helpers

- `test/stack.ts`
  - `upload(page, type, file)`: opens the upload form, picks the document type (`"Invoice"`, `"Lease"` or `"Market report"`), attaches a file from `fixtures/documents/`, and presses **Upload and extract**.
  - `restart(service)`, `stop(service)`, `start(service)`: run `docker compose` for the `worker` or `server` service, the same way an operator would.
  - `setEmulatorRules(rules, ttftMs)`: replaces the emulator's scripted replies for one scenario. A slow first token (`ttftMs`) holds a run open long enough to restart a container during it. `resetEmulator()` restores the normal replies.
  - `signIn(page)`: opens the document list. The session itself comes from `global-setup`.
- `test/global-setup.ts`: clicks **Sign in** once, waits for the list, and saves the session to `test-results/.auth/reviewer.json`. It signs in once because the server rate-limits sign-in.

## Rules for these tests

- Wait for visible state (`expect(...).toBeVisible()` and similar). Never wait for a fixed time.
- Find elements by role and accessible name. Use `exact: true` for buttons whose names overlap, and `filter({ visible: true })` where the layout keeps a hidden duplicate, such as the mobile status badge.
- Check what the reviewer sees, not how it's built. Logic that needs only the database or queue belongs in the integration tests of the package that owns it.
- A test that changes emulator rules or restarts a container must leave the stack normal for the next one. `afterEach` resets the emulator. Start a stopped service with `start`.

## Adding a test

1. Put it in the file for its flow: `review.e2e.test.ts` for a single document's review and recovery, or a new file for a new flow.
2. Upload through `upload()`, and sign in through the saved session.
3. Assert on visible text and roles. Save a screenshot if the state is worth looking at in the report.
4. Run `pnpm test:e2e` from the root, and check that the new test passes twice in a row.

## Troubleshooting

- **Docker isn't running.** The `up --wait` step fails before any test starts.
- **Port in use.** Something else is on 3001, 3000 or 4014. Stop it, or change the port mapping in `docker-compose.yml`.
- **The emulator is still slow after a failed run.** Reset it with `curl -s -X POST localhost:4014/_ai/reset`.
- **A test needs a fresh session.** Delete `test-results/.auth/reviewer.json`, and the next run signs in again.
