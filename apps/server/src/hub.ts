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

const LOOKBACK_MS = 5000;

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
	// What each document looked like when last pushed, so the fallback never repeats it.
	const lastSent = new Map<string, string>();

	function broadcast(message: HubMessage): void {
		for (const client of clients) {
			client(message);
		}
	}

	async function flush(): Promise<void> {
		const ids = [...pending];

		if (ids.length === 0 || clients.size === 0) {
			pending.clear();

			return;
		}

		// Ids leave the pending set only once read, so a failed read is retried by the next
		// change or fallback tick instead of being dropped.
		const documents = await readModel.summaries(ids);

		for (const id of ids) {
			pending.delete(id);
		}

		for (const document of documents) {
			const fingerprint = JSON.stringify(document);

			if (lastSent.get(document.id) !== fingerprint) {
				lastSent.set(document.id, fingerprint);
				broadcast({ type: "document", document });
			}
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
		} catch (error) {
			// ioredis keeps reconnecting; the fallback query covers the gap meanwhile.
			options.onError?.(error instanceof Error ? error : new Error(String(error)));
		}
	}

	// Subscribes on every ready, not once after connect: if Redis was down at startup the
	// first connect fails, and only a later ready can subscribe (ioredis re-subscribes only
	// channels it already had).
	async function subscribe(): Promise<void> {
		try {
			await subscriber.subscribe(EVENTS_CHANNEL);
			healthy = true;
		} catch (error) {
			options.onError?.(error instanceof Error ? error : new Error(String(error)));
		}
	}

	subscriber.on("ready", () => {
		void subscribe();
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
				// Looks back a few seconds past the last tick: a transaction that started
				// earlier can commit later with an older updated_at. Repeats are filtered in flush.
				const tick = await readModel.databaseNow();
				const changed = await readModel.changedSince(new Date(since.getTime() - LOOKBACK_MS));
				since = tick;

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

			const disconnect = (): void => {
				clients.delete(client);

				if (clients.size === 0) {
					lastSent.clear();
				}
			};

			try {
				return { first: { type: "snapshot", documents: await readModel.listDocuments() }, disconnect };
			} catch (error) {
				disconnect();
				throw error;
			}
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
