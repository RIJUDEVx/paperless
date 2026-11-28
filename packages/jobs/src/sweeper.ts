import { setTimeout as delay } from "node:timers/promises";

import type { Publisher } from "#/events.ts";
import type { Ledger } from "#/ledger.ts";
import type { JobQueue } from "#/queue.ts";

// Runs in both server and worker, reading only Postgres (ADR-0002). Any number of
// sweepers is safe: interrupting uses SKIP LOCKED and conditional updates, and
// re-enqueueing an attempt BullMQ still holds is a no-op.
export function createSweeper(options: {
	ledger: Ledger;
	queue: JobQueue;
	publisher: Publisher;
	intervalMs?: number;
	// How long a queued attempt may sit unacknowledged before it is enqueued again.
	staleAfterSeconds?: number;
	onError?: (error: Error) => void;
}) {
	const { ledger, queue, publisher } = options;
	const stopping = new AbortController();

	async function tick(): Promise<void> {
		for (const version of await ledger.sweepExpired()) {
			await publisher.publish({ kind: "status", ...version, status: "failed" });
		}

		for (const attemptId of await ledger.staleQueued(options.staleAfterSeconds)) {
			if (await queue.enqueue(attemptId)) {
				await ledger.markEnqueued(attemptId);
			}
		}
	}

	async function loop(): Promise<void> {
		while (!stopping.signal.aborted) {
			try {
				await tick();
			} catch (error) {
				options.onError?.(error instanceof Error ? error : new Error(String(error)));
			}

			await delay(options.intervalMs ?? 10_000, undefined, { signal: stopping.signal }).catch(() => undefined);
		}
	}

	return {
		tick,
		start: (): Promise<void> => loop(),
		stop: (): void => {
			stopping.abort();
		},
	};
}

export type Sweeper = ReturnType<typeof createSweeper>;
