import { setTimeout as delay } from "node:timers/promises";

import { EXTRACTION_STATUSES } from "@paperless/db/domain";
import { Redis } from "ioredis";
import * as v from "valibot";

// One Redis channel carries every live update (ADR-0001). Events say only what changed;
// the server reads the truth from Postgres before pushing it to browsers.
export const EVENTS_CHANNEL = "paperless:events";
const PUBLISH_TIMEOUT_MS = 500;

const STEPS = ["parsing", "asking_llm", "checking", "saving"] as const;

export type ExtractionStep = (typeof STEPS)[number];

const eventSchema = v.variant("kind", [
	v.object({
		kind: v.literal("status"),
		documentId: v.string(),
		versionId: v.string(),
		status: v.picklist(EXTRACTION_STATUSES),
	}),
	v.object({ kind: v.literal("step"), documentId: v.string(), versionId: v.string(), step: v.picklist(STEPS) }),
]);

export type ExtractionEvent = v.InferOutput<typeof eventSchema>;

// Parses one message from the channel; null for anything that is not an event.
export function parseEvent(message: string): ExtractionEvent | null {
	try {
		const result = v.safeParse(eventSchema, JSON.parse(message));

		return result.success ? result.output : null;
	} catch {
		return null;
	}
}

export type Publisher = {
	publish: (event: ExtractionEvent) => Promise<void>;
	close: () => Promise<void>;
};

// Fire-and-forget: a lost event costs nothing, because Postgres already holds the state
// and the server's fallback query finds it. Publishing never blocks on a dead Redis.
export function createPublisher(redisUrl: string): Publisher {
	const redis = new Redis(redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
	redis.on("error", () => {
		// ioredis reconnects on its own; the fallback query covers anything missed meanwhile.
	});

	return {
		publish: async (event) => {
			try {
				// Capped like enqueue: a hung Redis must not hold an upload or a worker.
				await Promise.race([redis.publish(EVENTS_CHANNEL, JSON.stringify(event)), delay(PUBLISH_TIMEOUT_MS)]);
			} catch {
				// Losing a live update is safe by design (ADR-0001).
			}
		},
		close: () => {
			redis.disconnect();

			return Promise.resolve();
		},
	};
}
