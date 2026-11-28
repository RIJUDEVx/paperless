import { createHash } from "node:crypto";

import type { Database } from "@paperless/db";
import { document, documentVersion, extractionAttempt, value, versionFile } from "@paperless/db/domain";
import type { DocumentType, FailureKind } from "@paperless/db/domain";
import type { ExtractedValue, ParsedPdf } from "@paperless/extraction";
import { and, eq, exists, inArray, isNull, lt, or, sql } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";

// The job ledger (ADR-0002): every fact about extraction lives here, in Postgres. Each
// method is one transaction, and every write by a worker is fenced by its claim token
// and the version's current attempt, so a stale or duplicate run can never write.

export type Claim = {
	attemptId: string;
	claimToken: string;
	versionId: string;
	documentId: string;
	documentType: DocumentType;
	resumedFromAttemptId: string | null;
};

type ExtractionInput = {
	bytes: Buffer;
	parsed: ParsedPdf | null;
	// A complete response an earlier attempt saved, and the attempt that made the call.
	reusable: { attemptId: string; rawResponse: string } | null;
};

export type VersionRef = { documentId: string; versionId: string };

export type NewDocument = {
	id?: string;
	type: DocumentType;
	title: string;
	filename: string;
	bytes: Buffer;
};

type Failure = {
	kind: FailureKind;
	message: string;
	prompt?: string | undefined;
	rawResponse?: string | undefined;
};

type Succeeded = {
	values: ExtractedValue[];
	prompt: string;
	rawResponse: string;
	provider: string;
	model: string;
	usage: Record<string, number | undefined>;
	reusedFromAttemptId: string | null;
};

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const RESUME_HOPS = 3;

// Only the attempt the version points at, holding its token, while running, may write.
function holds(claim: Claim) {
	return and(
		eq(extractionAttempt.id, claim.attemptId),
		eq(extractionAttempt.claimToken, claim.claimToken),
		eq(extractionAttempt.state, "running"),
	);
}

// Locks the attempt row when the claim still holds the version; the fence every write passes.
async function lockHeld(tx: Tx, claim: Claim): Promise<boolean> {
	const rows = await tx
		.select({ id: extractionAttempt.id })
		.from(extractionAttempt)
		.innerJoin(documentVersion, eq(documentVersion.currentAttemptId, extractionAttempt.id))
		.where(and(holds(claim), eq(documentVersion.status, "extracting")))
		.for("update");

	return rows.length === 1;
}

// Marks attempts abandoned and their versions failed as interrupted.
async function abandon(tx: Tx, attemptIds: string[]): Promise<VersionRef[]> {
	if (attemptIds.length === 0) {
		return [];
	}

	await tx
		.update(extractionAttempt)
		.set({
			state: "abandoned",
			errorKind: "interrupted",
			error: "The worker stopped while extracting.",
			finishedAt: sql`now()`,
		})
		.where(inArray(extractionAttempt.id, attemptIds));

	return await tx
		.update(documentVersion)
		.set({
			status: "failed",
			failureKind: "interrupted",
			failureReason: "Extraction was interrupted by a restart or crash. Resume continues from where it stopped.",
			updatedAt: sql`now()`,
		})
		.where(and(inArray(documentVersion.currentAttemptId, attemptIds), eq(documentVersion.status, "extracting")))
		.returning({ documentId: documentVersion.documentId, versionId: documentVersion.id });
}

export function createLedger(db: Database, options: { leaseSeconds?: number } = {}) {
	const lease = sql`now() + make_interval(secs => ${options.leaseSeconds ?? 60})`;

	return {
		// Upload and seed: a document with version 1 and a queued attempt. Null when a
		// document with that id already exists (the seed runs on every `compose up`).
		async createDocument(input: NewDocument): Promise<(VersionRef & { attemptId: string }) | null> {
			return await db.transaction(async (tx) => {
				const [created] = await tx
					.insert(document)
					.values({ id: input.id ?? crypto.randomUUID(), type: input.type, title: input.title })
					.onConflictDoNothing()
					.returning({ id: document.id });

				if (!created) {
					return null;
				}

				const [version] = await tx
					.insert(documentVersion)
					.values({
						documentId: created.id,
						number: 1,
						originalFilename: input.filename,
						byteSize: input.bytes.byteLength,
						sha256: createHash("sha256").update(input.bytes).digest("hex"),
					})
					.returning({ id: documentVersion.id });

				if (!version) {
					throw new Error("inserting the version returned no row");
				}

				await tx.insert(versionFile).values({ versionId: version.id, bytes: input.bytes });

				const [attempt] = await tx
					.insert(extractionAttempt)
					.values({ versionId: version.id, attemptNo: 1 })
					.returning({ id: extractionAttempt.id });

				if (!attempt) {
					throw new Error("inserting the attempt returned no row");
				}

				await tx
					.update(documentVersion)
					.set({ currentAttemptId: attempt.id })
					.where(eq(documentVersion.id, version.id));

				return { documentId: created.id, versionId: version.id, attemptId: attempt.id };
			});
		},

		async markEnqueued(attemptId: string): Promise<void> {
			await db
				.update(extractionAttempt)
				.set({ enqueuedAt: sql`now()` })
				.where(eq(extractionAttempt.id, attemptId));
		},

		// The single-winner claim: a duplicate delivery or a second worker gets null.
		async claim(attemptId: string, workerId: string): Promise<Claim | null> {
			return await db.transaction(async (tx) => {
				const [version] = await tx
					.select({ id: documentVersion.id, documentId: documentVersion.documentId, type: document.type })
					.from(documentVersion)
					.innerJoin(document, eq(document.id, documentVersion.documentId))
					.where(and(eq(documentVersion.currentAttemptId, attemptId), eq(documentVersion.status, "queued")))
					.for("update", { of: documentVersion });

				if (!version) {
					return null;
				}

				const [attempt] = await tx
					.update(extractionAttempt)
					.set({
						state: "running",
						claimToken: sql`gen_random_uuid()`,
						leaseUntil: lease,
						workerId,
						startedAt: sql`now()`,
					})
					.where(and(eq(extractionAttempt.id, attemptId), eq(extractionAttempt.state, "queued")))
					.returning();

				if (attempt?.claimToken == null) {
					return null;
				}

				await tx
					.update(documentVersion)
					.set({ status: "extracting", updatedAt: sql`now()` })
					.where(eq(documentVersion.id, version.id));

				return {
					attemptId,
					claimToken: attempt.claimToken,
					versionId: version.id,
					documentId: version.documentId,
					documentType: version.type,
					resumedFromAttemptId: attempt.resumedFromAttemptId,
				};
			});
		},

		// Extends the lease. False means the attempt is no longer ours: stop at once.
		async heartbeat(claim: Claim): Promise<boolean> {
			const rows = await db
				.update(extractionAttempt)
				.set({ leaseUntil: lease })
				.where(holds(claim))
				.returning({ id: extractionAttempt.id });

			return rows.length === 1;
		},

		async loadInput(claim: Claim): Promise<ExtractionInput> {
			const [row] = await db
				.select({
					bytes: versionFile.bytes,
					parsedText: documentVersion.parsedText,
					textItems: documentVersion.textItems,
					pageSizes: documentVersion.pageSizes,
				})
				.from(documentVersion)
				.innerJoin(versionFile, eq(versionFile.versionId, documentVersion.id))
				.where(eq(documentVersion.id, claim.versionId));

			if (!row) {
				throw new Error(`version ${claim.versionId} has no file`);
			}

			const parsed =
				row.parsedText !== null && row.textItems !== null && row.pageSizes !== null
					? { text: row.parsedText, items: row.textItems, pageSizes: row.pageSizes }
					: null;

			return { bytes: row.bytes, parsed, reusable: await findReusable(claim.resumedFromAttemptId) };
		},

		// Checkpoint: the parsed text is fixed per version, so it is written once.
		async saveParsed(claim: Claim, parsed: ParsedPdf): Promise<void> {
			await db
				.update(documentVersion)
				.set({ parsedText: parsed.text, textItems: parsed.items, pageSizes: parsed.pageSizes })
				.where(
					and(
						eq(documentVersion.id, claim.versionId),
						eq(documentVersion.currentAttemptId, claim.attemptId),
						eq(documentVersion.status, "extracting"),
						isNull(documentVersion.parsedText),
						exists(db.select({ id: extractionAttempt.id }).from(extractionAttempt).where(holds(claim))),
					),
				);
		},

		async recordPrompt(claim: Claim, input: { prompt: string; provider: string; model: string }): Promise<void> {
			await db
				.update(extractionAttempt)
				.set({ prompt: input.prompt, provider: input.provider, model: input.model })
				.where(holds(claim));
		},

		// A complete, schema-valid response: a checkpoint a later attempt may reuse.
		async recordResponse(
			claim: Claim,
			input: { rawResponse: string; usage: Record<string, number | undefined> },
		): Promise<void> {
			await db
				.update(extractionAttempt)
				.set({ rawResponse: input.rawResponse, responseReusable: true, usage: input.usage })
				.where(holds(claim));
		},

		// Writes every value exactly once, with the attempt and version transitions, under
		// the fence. False when the attempt was superseded or interrupted meanwhile.
		async succeed(claim: Claim, result: Succeeded): Promise<boolean> {
			return await db.transaction(async (tx) => {
				if (!(await lockHeld(tx, claim))) {
					return false;
				}

				if (result.values.length > 0) {
					await tx.insert(value).values(
						result.values.map((extracted) => ({
							versionId: claim.versionId,
							attemptId: claim.attemptId,
							field: extracted.field,
							fieldType: extracted.fieldType,
							value: extracted.value,
							llmValue: extracted.llmValue,
							evidence: extracted.evidence,
							gapKind: extracted.gapKind,
							gapReason: extracted.gapReason,
							ambiguous: extracted.ambiguous,
							locations: extracted.locations,
						})),
					);
				}

				const outcome: PgUpdateSetSource<typeof extractionAttempt> = {
					state: "succeeded",
					finishedAt: sql`now()`,
					prompt: result.prompt,
					provider: result.provider,
					model: result.model,
					reusedResponseFromAttemptId: result.reusedFromAttemptId,
				};

				// A reused response stays recorded on the attempt that made the call.
				if (result.reusedFromAttemptId === null) {
					outcome.rawResponse = result.rawResponse;
					outcome.usage = result.usage;
					outcome.responseReusable = true;
				}

				await tx.update(extractionAttempt).set(outcome).where(eq(extractionAttempt.id, claim.attemptId));
				await tx
					.update(documentVersion)
					.set({ status: "extracted", failureKind: null, failureReason: null, updatedAt: sql`now()` })
					.where(eq(documentVersion.id, claim.versionId));

				return true;
			});
		},

		async fail(claim: Claim, failure: Failure): Promise<boolean> {
			return await db.transaction(async (tx) => {
				if (!(await lockHeld(tx, claim))) {
					return false;
				}

				const outcome: PgUpdateSetSource<typeof extractionAttempt> = {
					state: "failed",
					finishedAt: sql`now()`,
					errorKind: failure.kind,
					error: failure.message,
				};

				if (failure.prompt !== undefined) {
					outcome.prompt = failure.prompt;
				}

				// A failed reply is kept for debugging but never reused (R17).
				if (failure.rawResponse !== undefined) {
					outcome.rawResponse = failure.rawResponse;
					outcome.responseReusable = false;
				}

				await tx.update(extractionAttempt).set(outcome).where(eq(extractionAttempt.id, claim.attemptId));
				await tx
					.update(documentVersion)
					.set({ status: "failed", failureKind: failure.kind, failureReason: failure.message, updatedAt: sql`now()` })
					.where(eq(documentVersion.id, claim.versionId));

				return true;
			});
		},

		// SIGTERM: the worker gives up its running attempt and says so at once.
		async interrupt(claim: Claim): Promise<boolean> {
			return await db.transaction(async (tx) => {
				if (!(await lockHeld(tx, claim))) {
					return false;
				}

				await abandon(tx, [claim.attemptId]);

				return true;
			});
		},

		// Attempts whose worker died without saying so: their lease ran out.
		// `lookaheadSeconds` treats leases ending that soon as already over, the same way
		// fake timers move time; the sweeper always passes 0.
		async sweepExpired(lookaheadSeconds = 0): Promise<VersionRef[]> {
			return await db.transaction(async (tx) => {
				const expired = await tx
					.select({ id: extractionAttempt.id })
					.from(extractionAttempt)
					.where(
						and(
							eq(extractionAttempt.state, "running"),
							lt(extractionAttempt.leaseUntil, sql`now() + make_interval(secs => ${lookaheadSeconds})`),
						),
					)
					.for("update", { skipLocked: true });

				return await abandon(
					tx,
					expired.map((row) => row.id),
				);
			});
		},

		// Queued attempts no queue has acknowledged recently: never enqueued (Redis was
		// down, or the process died after commit) or lost (FLUSHALL).
		async staleQueued(olderThanSeconds = 10): Promise<string[]> {
			const rows = await db
				.select({ id: extractionAttempt.id })
				.from(extractionAttempt)
				.where(
					and(
						eq(extractionAttempt.state, "queued"),
						or(
							isNull(extractionAttempt.enqueuedAt),
							lt(extractionAttempt.enqueuedAt, sql`now() - make_interval(secs => ${olderThanSeconds})`),
						),
					),
				)
				.limit(100);

			return rows.map((row) => row.id);
		},

		// Retry or resume a failed version: a new attempt that reuses whatever checkpoints
		// the previous one left. Null when the version is not failed (409).
		async retry(versionId: string): Promise<(VersionRef & { attemptId: string }) | null> {
			return await db.transaction(async (tx) => {
				const [version] = await tx
					.select({
						documentId: documentVersion.documentId,
						status: documentVersion.status,
						currentAttemptId: documentVersion.currentAttemptId,
					})
					.from(documentVersion)
					.where(eq(documentVersion.id, versionId))
					.for("update");

				if (version?.status !== "failed") {
					return null;
				}

				const [{ next } = { next: 1 }] = await tx
					.select({ next: sql<number>`coalesce(max(${extractionAttempt.attemptNo}), 0) + 1` })
					.from(extractionAttempt)
					.where(eq(extractionAttempt.versionId, versionId));

				const [attempt] = await tx
					.insert(extractionAttempt)
					.values({ versionId, attemptNo: next, resumedFromAttemptId: version.currentAttemptId })
					.returning({ id: extractionAttempt.id });

				if (!attempt) {
					throw new Error("inserting the attempt returned no row");
				}

				await tx
					.update(documentVersion)
					.set({
						status: "queued",
						currentAttemptId: attempt.id,
						failureKind: null,
						failureReason: null,
						updatedAt: sql`now()`,
					})
					.where(eq(documentVersion.id, versionId));

				return { documentId: version.documentId, versionId, attemptId: attempt.id };
			});
		},
	};

	// Follows `resumed_from` back a few hops to the attempt that saved a complete response.
	async function findReusable(attemptId: string | null): Promise<ExtractionInput["reusable"]> {
		let current = attemptId;

		for (let hop = 0; hop < RESUME_HOPS && current !== null; hop += 1) {
			const [row] = await db
				.select({
					rawResponse: extractionAttempt.rawResponse,
					reusable: extractionAttempt.responseReusable,
					reusedFrom: extractionAttempt.reusedResponseFromAttemptId,
					resumedFrom: extractionAttempt.resumedFromAttemptId,
				})
				.from(extractionAttempt)
				.where(eq(extractionAttempt.id, current));

			if (row?.reusable === true && row.rawResponse !== null) {
				return { attemptId: current, rawResponse: row.rawResponse };
			}

			current = row?.reusedFrom ?? row?.resumedFrom ?? null;
		}

		return null;
	}
}

export type Ledger = ReturnType<typeof createLedger>;
