import { once } from "node:events";

import { startTestDatabase } from "@paperless/db/test-database";
import type { TestDatabase } from "@paperless/db/test-database";
import { llmConfig } from "@paperless/extraction";
import { createLedger, createPublisher, createRunner, EVENTS_CHANNEL, parseEvent } from "@paperless/jobs";
import type { ExtractionEvent, Ledger, Publisher, Runner } from "@paperless/jobs";
import { fixture, startEmulator, startRedis } from "@paperless/testkit";
import type { Emulator, TestRedis } from "@paperless/testkit";
import { Redis } from "ioredis";

export type Harness = {
	database: TestDatabase;
	redis: TestRedis;
	emulator: Emulator;
	ledger: Ledger;
	publisher: Publisher;
	events: ExtractionEvent[];
	// Resolves with the first event (already seen or yet to come) the predicate accepts.
	nextEvent: (predicate: (event: ExtractionEvent) => boolean, timeoutMs?: number) => Promise<ExtractionEvent>;
	runner: (overrides?: { ledger?: Ledger; heartbeatMs?: number; model?: string }) => Runner;
	upload: (file?: string) => Promise<{ documentId: string; versionId: string; attemptId: string }>;
	stop: () => Promise<void>;
};

// Real Postgres, Redis and emulator, a ledger with a short lease so expiry is testable,
// and a subscriber recording every event the publisher sends.
export async function startHarness(options: { leaseSeconds?: number } = {}): Promise<Harness> {
	const [database, redis, emulator] = await Promise.all([startTestDatabase(), startRedis(), startEmulator()]);
	const ledger = createLedger(database.db, { leaseSeconds: options.leaseSeconds ?? 2 });
	const publisher = createPublisher(redis.url);
	const llm = llmConfig({ AI_BASE_URL: emulator.origin, LLM_TIMEOUT_MS: 90_000 });
	const subscriber = new Redis(redis.url);
	const events: ExtractionEvent[] = [];
	const bus = new EventTarget();

	await subscriber.subscribe(EVENTS_CHANNEL);
	subscriber.on("message", (_channel, message: string) => {
		const event = parseEvent(message);

		if (event !== null) {
			events.push(event);
			bus.dispatchEvent(new Event("event"));
		}
	});

	return {
		database,
		redis,
		emulator,
		ledger,
		publisher,
		events,
		nextEvent: async (predicate, timeoutMs = 15_000) => {
			const seen = events.find(predicate);

			if (seen) {
				return seen;
			}

			const signal = AbortSignal.timeout(timeoutMs);

			for (;;) {
				await once(bus, "event", { signal });
				const found = events.find(predicate);

				if (found) {
					return found;
				}
			}
		},
		runner: (overrides = {}) =>
			createRunner({
				ledger: overrides.ledger ?? ledger,
				publisher,
				llm: { ...llm, model: overrides.model ?? llm.model },
				workerId: "test-worker",
				heartbeatMs: overrides.heartbeatMs ?? 500,
			}),
		upload: async (file = "invoice-001.pdf") => {
			const created = await ledger.createDocument({
				type: "invoice",
				title: file,
				filename: file,
				bytes: fixture(file),
			});

			if (created === null) {
				throw new Error("document already exists");
			}

			return created;
		},
		stop: async () => {
			subscriber.disconnect();
			await publisher.close();
			await Promise.all([database.stop(), redis.stop(), emulator.stop()]);
		},
	};
}
