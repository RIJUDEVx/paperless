import { setTimeout as delay } from "node:timers/promises";

import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

// BullMQ is only a wake-up hint (ADR-0002): a job says "look at attempt X". Postgres
// decides everything, so BullMQ never retries and keeps no finished jobs.
const QUEUE = "extraction";
const ENQUEUE_TIMEOUT_MS = 500;

export type JobQueue = {
	// True when Redis acknowledged the job within the timeout; false is never an error.
	enqueue: (attemptId: string) => Promise<boolean>;
	close: () => Promise<void>;
};

export function createQueue(redisUrl: string): JobQueue {
	// No offline queue: with Redis down, `add` fails at once instead of hanging the upload.
	const connection = new Redis(redisUrl, { enableOfflineQueue: false, maxRetriesPerRequest: 1 });
	connection.on("error", () => {
		// The sweeper enqueues again once Redis is back.
	});
	const queue = new Queue(QUEUE, { connection });
	queue.on("error", () => {
		// Same as above.
	});

	return {
		enqueue: async (attemptId) => {
			const added = queue
				.add("extract", { attemptId }, { jobId: attemptId, attempts: 1, removeOnComplete: true, removeOnFail: true })
				.then(() => true)
				.catch(() => false);

			return await Promise.race([added, delay(ENQUEUE_TIMEOUT_MS, false)]);
		},
		close: async () => {
			await queue.close();
			connection.disconnect();
		},
	};
}

export type JobConsumer = { close: () => Promise<void> };

export function createConsumer(
	redisUrl: string,
	handle: (attemptId: string) => Promise<void>,
	options: { concurrency?: number } = {},
): JobConsumer {
	const connection = new Redis(redisUrl, { maxRetriesPerRequest: null });

	const worker = new Worker<{ attemptId: string }>(
		QUEUE,
		async (job) => {
			await handle(job.data.attemptId);
		},
		{ connection, concurrency: options.concurrency ?? 2 },
	);

	worker.on("error", () => {
		// After FLUSHALL, completing a job whose key vanished fails; Postgres already holds
		// the outcome, so there is nothing to do.
	});

	return {
		close: async () => {
			await worker.close();
			connection.disconnect();
		},
	};
}
