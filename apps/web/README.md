# web

The review UI: TanStack Start, React 19, Tailwind v4 and shadcn (base-lyra, square corners, `@base-ui` underneath). It lists documents, uploads PDFs, and reviews values beside the PDF page their evidence came from.

## Screens

| Route | File | What it shows |
|---|---|---|
| `/login` | `src/routes/login.tsx` | Sign-in. A split layout with the sample invoice on the right. If you're already signed in, it sends you to `/`. |
| `/` | `src/routes/_auth/index.tsx` → `components/document-list.tsx` | Filters with counts (needs review, in progress, failed, reviewed), a sortable table, and drag-and-drop upload. The first-run empty state explains the app. |
| `/documents/:documentId` | `src/routes/_auth/documents.$documentId.tsx` → `components/document-detail.tsx` | The document header, its extraction progress, the value list, and the PDF with the selected value's evidence highlighted. |
| not found and errors | `src/router.tsx`, `components/document-detail.tsx` | A not-found page with a link back, and an error page for a document that can't be opened. |

`_auth/route.tsx` is the signed-in layout: the sticky header, the outlet, and the connection notice. Routes under `_auth` redirect to `/login` without a session.

### The review screen

- **Value list** (`components/value-list.tsx`). Each value is a card: field, value, the quote on one line, and a status. Pending values come first. The order stays fixed while you review, so an approved card doesn't jump away from the cursor.
- **Keyboard.** `J`/`K` or the arrows move, `A` approves a pending value, `C` opens the correction form, `Esc` cancels. After a review the next pending value is selected.
- **Corrections** (`components/review-actions.tsx`). The form starts with the current value. Saving the same value again doesn't send a request; a value equal to the extracted value is recorded as an approval, and the app says so (`lib/review.ts`).
- **Reviewed values** keep their card height. Approve and Correct appear only on pending values. The reviewer and note (or "in the previous version") show on the right.
- **PDF** (`components/pdf-viewer.tsx`). pdf.js renders the page. The evidence boxes are stored as page fractions, so they stay put at any zoom. The first box scrolls into view. The viewer loads only on this page. On small screens it's replaced by **Open PDF**, which opens the file in a new tab.

- **Earlier versions** (`components/version/`). Once a document has two versions, "Version 2 of 2" in the header opens any of them. An earlier version shows its own values, reviews, evidence and PDF, read-only. It is in the URL (`?version=1`), so it can be linked to and Back works.

### The document list

- Sort by any column header. The first click uses that column's default direction, and a second click flips it. The default is most recently updated first. The sort and filter are kept in the URL (`lib/list-search.ts`, `lib/document-sort.ts`), so Back doesn't undo them.
- The **Upload new version** button and the upload form both check the file before sending it: it must be a PDF, at most 10 MB. The document type is guessed from the file name and confirmed before upload.

## How it talks to the server

- `/api/*` is proxied to the [server](../server/README.md) by `src/routes/api/$.ts`. The browser sees one origin, so session cookies need no CORS. `/api/auth` keeps its prefix; the other routes drop `/api`. `lib/upstream.ts` builds the target, and a request's path can never change its host. If the server is down, the proxy answers 503 with a plain message.
- Requests use the typed client from `@paperless/server/client` (`src/lib/api.ts`). A route the server changes breaks the build.
- Live status comes from one `EventSource` per tab (`src/lib/live.ts`), read with `useSyncExternalStore`. A new snapshot after every reconnect means nothing missed stays missed. While the stream is down, a notice floats at the bottom of the screen (`components/connection-banner.tsx`).
- Extraction progress uses the step events (`lib/steps.ts`, `components/extraction-progress.tsx`).

## Environment

Declared with varlock in the root [.env.schema](../../.env.schema), read through `src/env.server.ts`:

| Variable | Default | Use |
|---|---|---|
| `API_URL` | `http://localhost:3000` | Where the proxy sends `/api/*`. Read on the server only. Compose sets it. |

`pnpm env:generate` regenerates the types after you change the schema.

## Layout

```
src/
  routes/           file routes (see Screens)
  components/       screens and their parts
  lib/
    api.ts          typed client and error reading
    auth-client.ts  Better Auth client
    live.ts         the one live stream, as an external store
    review.ts       review mutation and its notices
    document-sort.ts sort keys, first direction, comparators
    list-search.ts  filter and sort in the URL
    attention.ts    which value to show first
    highlight.ts    what the PDF viewer highlights
    upstream.ts     where /api/* goes on the server
    progress.ts     gap and reviewed counts
    steps.ts        labels for extraction steps
    format.ts       document types, field labels, plurals
    time.ts         relative and absolute times
  index.css         the stylesheet (imports @paperless/ui)
  routeTree.gen.ts  generated by TanStack Router; do not edit
```

## Conventions

- Imports inside the app use `#/` with the real file extension, for example `#/lib/api.ts`.
- No direct `useEffect`. Use event handlers, callback refs with cleanup, derived state, or a `key` to reset state. Set state during render only for resets that depend on props.
- Shared primitives come from `@paperless/ui`. Colours come from its palette tokens, not from raw values.
- Keep the review keyboard shortcuts and their hints in step with the root README.

## Scripts

Run from the repo root (`pnpm dev:web` starts only this app):

| Script | Does |
|---|---|
| `dev` | Vite dev server (`pnpm dev:web`). |
| `build` | Production build. |
| `serve` | Serves the production build. |
| `check-types` | Builds, then type-checks with `tsc`. |
| `lint`, `fix` | Ultracite. |

With `docker compose up` the app runs at <http://localhost:3001>. The end-to-end tests in [`apps/e2e`](../e2e/README.md) cover the screens above.
