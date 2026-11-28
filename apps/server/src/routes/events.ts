import { once } from "node:events";

import { Hono } from "hono";
import { streamSSE } from "hono/streaming";

import type { AppEnv, Deps } from "#/context.ts";
import type { HubMessage } from "#/hub.ts";

const HEARTBEAT_MS = 15_000;

// One stream per browser tab (ADR-0001): a snapshot of every document on connect, then
// one summary per change and the live step of running attempts. EventSource reconnects
// on its own, and the snapshot it gets on reconnect replaces anything it missed.
export function eventRoutes(deps: Deps) {
	return new Hono<AppEnv>().get("/events", (c) => {
		c.header("Cache-Control", "no-cache, no-transform");
		c.header("X-Accel-Buffering", "no");

		return streamSSE(c, async (stream) => {
			const outbox: HubMessage[] = [];
			const bell = new EventTarget();
			const closed = new AbortController();

			// Registered before anything awaits, so a client that leaves during the
			// snapshot read still ends the loop and leaves the hub.
			stream.onAbort(() => {
				closed.abort();
			});

			const connection = await deps.hub.connect((message) => {
				outbox.push(message);
				bell.dispatchEvent(new Event("message"));
			});

			try {
				await stream.writeSSE({ event: connection.first.type, data: JSON.stringify(connection.first) });

				while (!closed.signal.aborted && !stream.aborted) {
					const message = outbox.shift();

					if (message !== undefined) {
						await stream.writeSSE({ event: message.type, data: JSON.stringify(message) });
						continue;
					}

					const quiet = await once(bell, "message", {
						signal: AbortSignal.any([closed.signal, AbortSignal.timeout(HEARTBEAT_MS)]),
					})
						.then(() => false)
						.catch(() => true);

					if (quiet && !closed.signal.aborted) {
						await stream.write(": heartbeat\n\n");
					}
				}
			} finally {
				connection.disconnect();
			}
		});
	});
}
