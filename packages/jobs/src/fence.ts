import type { Database } from "@paperless/db";
import { documentVersion, extractionAttempt } from "@paperless/db/domain";
import type { DocumentType } from "@paperless/db/domain";
import { and, eq, inArray, sql } from "drizzle-orm";

// The fence every worker write passes (ADR-0002): only the attempt the version points at,
// holding its claim token, while running, may write.

export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type Claim = {
	attemptId: string;
	claimToken: string;
	versionId: string;
	documentId: string;
	documentType: DocumentType;
	resumedFromAttemptId: string | null;
};

export type VersionRef = { documentId: string; versionId: string };

// Only the attempt the version points at, holding its token, while running, may write.
export function holds(claim: Claim) {
	return and(
		eq(extractionAttempt.id, claim.attemptId),
		eq(extractionAttempt.claimToken, claim.claimToken),
		eq(extractionAttempt.state, "running"),
	);
}

// Locks the attempt row when the claim still holds the version; the fence every write passes.
export async function lockHeld(tx: Tx, claim: Claim): Promise<boolean> {
	const rows = await tx
		.select({ id: extractionAttempt.id })
		.from(extractionAttempt)
		.innerJoin(documentVersion, eq(documentVersion.currentAttemptId, extractionAttempt.id))
		.where(and(holds(claim), eq(documentVersion.status, "extracting")))
		.for("update");

	return rows.length === 1;
}

// Marks attempts abandoned and their versions failed as interrupted.
export async function abandon(tx: Tx, attemptIds: string[]): Promise<VersionRef[]> {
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
