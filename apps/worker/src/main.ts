import "varlock/auto-load";
import { hostname } from "node:os";

import { createDb } from "@paperless/db";
import { llmConfig } from "@paperless/extraction";
import {
	createConsumer,
	createLedger,
	createPublisher,
	createQueue,
	createRunner,
	createSweeper,
} from "@paperless/jobs";
import { ENV } from "varlock/env";

// The extraction worker: consumes wake-up jobs, runs each attempt under the Postgres
// ledger, and sweeps expired leases and unacknowledged attempts (ADR-0002).

function log(level: "info" | "error", message: string): void {
	process.stdout.write(`${JSON.stringify({ level, service: "worker", message })}\n`);
}

if (ENV.DATABASE_URL === undefined || ENV.DATABASE_URL === "") {
	throw new Error("DATABASE_URL is required.");
}

const db = createDb({ DATABASE_URL: ENV.DATABASE_URL });
const ledger = createLedger(db);
const publisher = createPublisher(ENV.REDIS_URL);
const queue = createQueue(ENV.REDIS_URL);
const llm = llmConfig(ENV);
const runner = createRunner({ ledger, publisher, llm, workerId: `${hostname()}:${process.pid}` });

const consumer = createConsumer(ENV.REDIS_URL, async (attemptId) => {
	await runner.run(attemptId);
});

const sweeper = createSweeper({
	ledger,
	queue,
	publisher,
	onError: (error) => {
		log("error", error.message);
	},
});

void sweeper.start();

log("info", `extracting with ${llm.provider} (${llm.model})`);

let stopping = false;

// `docker compose stop` / `restart` sends SIGTERM: report running attempts as
// interrupted before exiting, so the browser shows Resume at once (D26).
async function shutdown(): Promise<void> {
	if (stopping) {
		return;
	}

	stopping = true;
	sweeper.stop();
	await runner.interruptAll();
	await consumer.close();
	await queue.close();
	await publisher.close();
	await db.$client.end();
	log("info", "stopped");
	process.exit(0);
}

process.on("SIGTERM", () => {
	void shutdown();
});

process.on("SIGINT", () => {
	void shutdown();
});
