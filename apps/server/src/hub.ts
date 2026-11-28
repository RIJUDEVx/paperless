import { setTimeout as delay } from "node:timers/promises";

import { EVENTS_CHANNEL, parseEvent } from "@paperless/jobs";
import type { ExtractionStep } from "@paperless/jobs";
import { Redis } from "ioredis";

import type { ReadModel } from "#/read-model.ts";
import type { DocumentSummary } from "#/views.ts";

// What a browser stream receives (ADR-0001): full document summaries read from Postgres,
// never the raw Redis event, plus the live step of a running attempt.
export type HubMessage =
	| { type: "snapshot"; documents: DocumentSummary[] }
	| { type: "document"; document: DocumentSummary }
	| { type: "step"; documentId: string; versionId: string; step: ExtractionStep };

export type HubClient = (message: HubMessage) => void;

export type HubOptions = {
	readModel: ReadModel;
	redisUrl: string;
	// Fallback query interval while the Redis subscriber is down, and while it is healthy.
	degradedMs?: number;
	healthyMs?: number;
	onError?: (error: Error) => void;
};

// One Redis subscriber per server process, fanned out in memory to every stream. A
// change is read from Postgres once, however many streams watch it.
export function createHub(options: HubOptions) {
	const { readModel } = options;
	const clients = new Set<HubClient>();
	const pending = new Set<string>();
	const stopping = new AbortController();
	const subscriber = new Redis(options.redisUrl, { maxRetriesPerRequest: null, lazyConnect: true });
	let healthy = false;
	let since = new Date();
	let flushing: Promise<void> | null = null;

	function broadcast(message: HubMessage): void {
		for (const client of clients) {
			client(message);
		}
	}

	async function flush(): Promise<void> {
		const ids = [...pending];
		pending.clear();

		if (ids.length === 0 || clients.size === 0) {
			return;
		}

		for (const document of await readModel.summaries(ids)) {
			broadcast({ type: "document", document });
		}
	}

	// Coalesces bursts: changes that arrive while a read runs are read together right after.
	async function drain(): Promise<void> {
		try {
			while (pending.size > 0) {
				await flush();
			}
		} catch (error) {
			options.onError?.(error instanceof Error ? error : new Error(String(error)));
		} finally {
			flushing = null;
		}
	}

	function schedule(documentId: string): void {
		pending.add(documentId);
		flushing ??= drain();
	}

	async function connectRedis(): Promise<void> {
		try {
			await subscriber.connect();
			await subscriber.subscribe(EVENTS_CHANNEL);
		} catch (error) {
			// ioredis keeps reconnecting; the fallback query covers the gap meanwhile.
			options.onError?.(error instanceof Error ? error : new Error(String(error)));
		}
	}

	subscriber.on("ready", () => {
		healthy = true;
	});
	subscriber.on("close", () => {
		healthy = false;
	});
	subscriber.on("error", () => {
		healthy = false;
	});
	subscriber.on("message", (_channel, message: string) => {
		const event = parseEvent(message);

		if (event?.kind === "status") {
			schedule(event.documentId);
		} else if (event?.kind === "step") {
			broadcast({ type: "step", documentId: event.documentId, versionId: event.versionId, step: event.step });
		}
	});

	// Redis pub/sub is fire-and-forget, so Postgres covers whatever it missed: one indexed
	// query per process, only while someone watches, faster while Redis is down.
	async function fallback(): Promise<void> {
		while (!stopping.signal.aborted) {
			const wait = healthy ? (options.healthyMs ?? 15_000) : (options.degradedMs ?? 2000);
			await delay(wait, undefined, { signal: stopping.signal }).catch(() => undefined);

			if (clients.size === 0 || stopping.signal.aborted) {
				continue;
			}

			try {
				const changed = await readModel.changedSince(since);
				since = changed.latest ?? since;

				for (const id of changed.ids) {
					schedule(id);
				}
			} catch (error) {
				options.onError?.(error instanceof Error ? error : new Error(String(error)));
			}
		}
	}

	return {
		async start(): Promise<void> {
			since = await readModel.databaseNow();
			void fallback();
			// Never blocks startup on Redis: ioredis keeps reconnecting and resubscribes, and
			// the fallback query runs at the faster interval until it does.
			void connectRedis();
			await Promise.resolve();
		},

		// Registers a stream and returns its first message: every document as it is now.
		async connect(client: HubClient): Promise<{ first: HubMessage; disconnect: () => void }> {
			clients.add(client);
			const documents = await readModel.listDocuments();

			return {
				first: { type: "snapshot", documents },
				disconnect: () => {
					clients.delete(client);
				},
			};
		},

		isHealthy: (): boolean => healthy,

		stop(): void {
			stopping.abort();
			subscriber.disconnect();
			clients.clear();
		},
	};
}

export type Hub = ReturnType<typeof createHub>;
