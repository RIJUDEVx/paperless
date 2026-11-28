# Live status over SSE: Redis pushes, Postgres decides

Extraction status changes while a reviewer is looking at the list, so the UI streams it over Server-Sent Events instead of polling or refreshing on demand. The worker commits each status change to Postgres first, then publishes a small `{documentId, versionId, status}` event on one Redis channel. Sub-steps of a running attempt (parsing, asking the LLM, checking evidence, saving) go to Redis only, because losing one costs nothing. Each server process holds one Redis subscriber and fans events out in memory. On every event it reads the document from Postgres once, however many tabs watch it, and pushes the full snapshot. A stream also sends a snapshot when it connects, so reconnects need no catch-up.

Redis pub/sub is fire-and-forget, so Postgres covers the gaps. While the subscriber is down, one query per process (`updated_at > last seen`, over documents that are being watched and are not yet terminal) runs every 2 s. While Redis is healthy, the same query runs every 15 s as a safety net. Nothing runs when nobody is watching. Streams send a heartbeat comment every 15 s, and `EventSource` reconnects on its own after a server restart.

## Considered options

- **Polling** is simpler and survives everything, but the user chose push. With full snapshots and the Postgres fallback, push costs little more.
- **Postgres `LISTEN/NOTIFY`** inside the commit would close the publish gap entirely. It was set aside so that Redis carries the live traffic. It is the first thing to revisit if the fallback query ever matters.
- **BullMQ `QueueEvents`** describes jobs, not documents, and is reported to go quiet after a Redis reconnect.

## Consequences

- Each browser tab opens one stream (`/api/events`) and filters on the client. Browsers allow six HTTP/1.1 connections per origin, so one stream per open document would starve ordinary requests.
- The web origin proxies `/api/*` without buffering, so the stream reaches the browser as it is written.
