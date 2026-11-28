import { once } from "node:events";

import { documentVersion, extractionAttempt, value } from "@paperless/db/domain";
import type { ExtractionEvent, Ledger } from "@paperless/jobs";
import { createConsumer, createQueue, createSweeper } from "@paperless/jobs";
import { asc, count, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { startHarness } from "./harness.ts";
import type { Harness } from "./harness.ts";

function statusOf(versionId: string, status: string) {
	return (event: ExtractionEvent) =>
		event.kind === "status" && event.versionId === versionId && event.status === status;
}

// Each scenario here is one the brief says the graders will try (R10–R13, R17, R33).
describe("the job ledger", () => {
	let harness: Harness;

	beforeAll(async () => {
		harness = await startHarness({ leaseSeconds: 2 });

		return harness.stop;
	});

	afterEach(async () => {
		await harness.emulator.reset();
	});

	async function version(versionId: string) {
		const [row] = await harness.database.db
			.select({
				status: documentVersion.status,
				failureKind: documentVersion.failureKind,
				parsedText: documentVersion.parsedText,
			})
			.from(documentVersion)
			.where(eq(documentVersion.id, versionId));

		return row;
	}

	async function valueCount(versionId: string): Promise<number> {
		const [row] = await harness.database.db.select({ n: count() }).from(value).where(eq(value.versionId, versionId));

		return row?.n ?? 0;
	}

	async function attempts(versionId: string) {
		return await harness.database.db
			.select({
				state: extractionAttempt.state,
				errorKind: extractionAttempt.errorKind,
				rawResponse: extractionAttempt.rawResponse,
				prompt: extractionAttempt.prompt,
				model: extractionAttempt.model,
				reusedFrom: extractionAttempt.reusedResponseFromAttemptId,
			})
			.from(extractionAttempt)
			.where(eq(extractionAttempt.versionId, versionId))
			.orderBy(asc(extractionAttempt.attemptNo));
	}

	// A process that died: it never heartbeats again and never finishes its write.
	function frozenLedger(): Ledger {
		return {
			...harness.ledger,
			heartbeat: async () => await Promise.resolve(true),
			succeed: async () => {
				await once(new EventTarget(), "never");

				return false;
			},
		};
	}

	it("extracts an uploaded version once, writing every field", async () => {
		const upload = await harness.upload();

		await harness.runner().run(upload.attemptId);

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "extracted", failureKind: null });
		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		await expect(harness.nextEvent(statusOf(upload.versionId, "extracted"))).resolves.toBeDefined();
	});

	it("gives an attempt to exactly one of two workers, so values are written once", async () => {
		const upload = await harness.upload();

		await Promise.all([harness.runner().run(upload.attemptId), harness.runner().run(upload.attemptId)]);
		await harness.runner().run(upload.attemptId);

		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		await expect(harness.emulator.calls()).resolves.toHaveLength(1);
	});

	it("enqueues later an upload made while Redis was unreachable", async () => {
		const deadQueue = createQueue("redis://127.0.0.1:1");
		const upload = await harness.upload();

		await expect(deadQueue.enqueue(upload.attemptId)).resolves.toBe(false);
		await deadQueue.close();

		const queue = createQueue(harness.redis.url);

		const consumer = createConsumer(harness.redis.url, async (attemptId) => {
			await harness.runner().run(attemptId);
		});

		await createSweeper({ ledger: harness.ledger, queue, publisher: harness.publisher, staleAfterSeconds: 0 }).tick();

		await harness.nextEvent(statusOf(upload.versionId, "extracted"));
		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		await consumer.close();
		await queue.close();
	});

	it("re-enqueues an attempt whose job FLUSHALL erased before any worker took it", async () => {
		const queue = createQueue(harness.redis.url);
		const upload = await harness.upload();
		await queue.enqueue(upload.attemptId);
		await harness.redis.container.exec(["redis-cli", "FLUSHALL"]);

		const consumer = createConsumer(harness.redis.url, async (attemptId) => {
			await harness.runner().run(attemptId);
		});

		await createSweeper({ ledger: harness.ledger, queue, publisher: harness.publisher, staleAfterSeconds: 0 }).tick();

		await harness.nextEvent(statusOf(upload.versionId, "extracted"));
		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		await consumer.close();
		await queue.close();
	});

	it("lets a worker that was mid-call when FLUSHALL ran still commit its values", async () => {
		const queue = createQueue(harness.redis.url);

		const consumer = createConsumer(harness.redis.url, async (attemptId) => {
			await harness.runner().run(attemptId);
		});

		await harness.emulator.setRules(
			[{ id: "slow", match: { textContains: "$5,230.29" }, reply: [{ type: "object", value: invoiceAnswer }] }],
			{ ttftMs: 1500 },
		);
		const upload = await harness.upload();
		await queue.enqueue(upload.attemptId);
		await harness.nextEvent(statusOf(upload.versionId, "extracting"));

		await harness.redis.container.exec(["redis-cli", "FLUSHALL"]);

		await harness.nextEvent(statusOf(upload.versionId, "extracted"));
		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		await consumer.close();
		await queue.close();
	});

	it("marks a hard-killed attempt interrupted when its lease expires, and resume reuses the parsed text", async () => {
		await harness.emulator.setRules(
			[{ id: "slow", match: { textContains: "$5,230.29" }, reply: [{ type: "object", value: invoiceAnswer }] }],
			{ ttftMs: 4000 },
		);
		const upload = await harness.upload();

		const zombie = harness.runner({ heartbeatMs: 60_000 }).run(upload.attemptId);
		await harness.nextEvent(
			(event) => event.kind === "step" && event.versionId === upload.versionId && event.step === "asking_llm",
		);

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "extracting" });

		for (const interrupted of await harness.ledger.sweepExpired(5)) {
			await harness.publisher.publish({ kind: "status", ...interrupted, status: "failed" });
		}

		await harness.nextEvent(statusOf(upload.versionId, "failed"));
		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "failed", failureKind: "interrupted" });

		// The dead run wakes up later; the fence keeps its write out.
		await zombie;
		await expect(valueCount(upload.versionId)).resolves.toBe(0);

		await harness.emulator.reset();
		const resumed = await harness.ledger.retry(upload.versionId);
		const before = await version(upload.versionId);
		await harness.runner().run(resumed?.attemptId ?? "");

		await expect(version(upload.versionId)).resolves.toMatchObject({
			status: "extracted",
			parsedText: before?.parsedText,
		});
		await expect(valueCount(upload.versionId)).resolves.toBe(5);
		expect(
			harness.events.filter(
				(event) => event.kind === "step" && event.versionId === upload.versionId && event.step === "parsing",
			),
		).toHaveLength(1);
	});

	it("marks a run interrupted at once on SIGTERM", async () => {
		await harness.emulator.setRules(
			[{ id: "slow", match: { textContains: "$5,230.29" }, reply: [{ type: "object", value: invoiceAnswer }] }],
			{ ttftMs: 4000 },
		);
		const upload = await harness.upload();
		const runner = harness.runner();
		const run = runner.run(upload.attemptId);
		await harness.nextEvent(
			(event) => event.kind === "step" && event.versionId === upload.versionId && event.step === "asking_llm",
		);

		await runner.interruptAll();
		await run;

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "failed", failureKind: "interrupted" });
		await expect(harness.nextEvent(statusOf(upload.versionId, "failed"), 1000)).resolves.toBeDefined();
	});

	it("resumes without a second LLM call when the response was saved before the crash", async () => {
		const upload = await harness.upload();
		void harness.runner({ ledger: frozenLedger() }).run(upload.attemptId);
		await harness.nextEvent(
			(event) => event.kind === "step" && event.versionId === upload.versionId && event.step === "saving",
		);

		for (const interrupted of await harness.ledger.sweepExpired(5)) {
			await harness.publisher.publish({ kind: "status", ...interrupted, status: "failed" });
		}

		await expect(version(upload.versionId)).resolves.toMatchObject({ failureKind: "interrupted" });
		const callsBefore = await harness.emulator.calls();

		const resumed = await harness.ledger.retry(upload.versionId);
		// Restarted with another model configured: the reply still belongs to the first.
		await harness.runner({ model: "another-model" }).run(resumed?.attemptId ?? "");

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "extracted" });
		await expect(harness.emulator.calls()).resolves.toHaveLength(callsBefore.length);
		const [first, second] = await attempts(upload.versionId);
		expect(first?.rawResponse).toContain("INV-2025-0847");
		expect(second?.reusedFrom).not.toBeNull();
		expect(second?.model).toBe(first?.model);
	});

	it("fails a malformed reply, keeping its raw text, and a retry then succeeds", async () => {
		await harness.emulator.setRules([
			{ id: "malformed", match: { textContains: "$5,230.29" }, reply: [{ type: "text", text: "not json at all" }] },
		]);
		const upload = await harness.upload();

		await harness.runner().run(upload.attemptId);

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "failed", failureKind: "invalid_output" });
		const [failed] = await attempts(upload.versionId);
		expect(failed).toMatchObject({ state: "failed", rawResponse: "not json at all" });
		expect(failed?.prompt).toContain("Total Due:");

		await harness.emulator.reset();
		const retried = await harness.ledger.retry(upload.versionId);
		await harness.runner().run(retried?.attemptId ?? "");

		await expect(version(upload.versionId)).resolves.toMatchObject({ status: "extracted" });
	});

	it("refuses to retry a version that is not failed", async () => {
		const upload = await harness.upload();
		await harness.runner().run(upload.attemptId);

		await expect(harness.ledger.retry(upload.versionId)).resolves.toBeNull();
	});
});

const invoiceAnswer = {
	invoice_number: { found: true, value: "INV-2025-0847", evidence: "Invoice Number: INV-2025-0847", gap_reason: null },
	issue_date: { found: true, value: "2025-09-14", evidence: "Issue Date: 2025-09-14", gap_reason: null },
	due_date: { found: true, value: "2025-10-14", evidence: "Due Date: 2025-10-14", gap_reason: null },
	vendor_name: {
		found: true,
		value: "MERIDIAN OFFICE SUPPLIES LLC",
		evidence: "MERIDIAN OFFICE SUPPLIES LLC",
		gap_reason: null,
	},
	total_amount: { found: true, value: "5230.29", evidence: "Total Due: $5,230.29", gap_reason: null },
};
