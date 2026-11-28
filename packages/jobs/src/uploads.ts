import { createHash } from "node:crypto";

import type { Database } from "@paperless/db";
import { document, documentVersion, extractionAttempt, versionFile } from "@paperless/db/domain";
import type { DocumentType } from "@paperless/db/domain";
import { desc, eq } from "drizzle-orm";

import type { VersionRef } from "#/fence.ts";

export type NewDocument = {
	id?: string;
	type: DocumentType;
	title: string;
	filename: string;
	bytes: Buffer;
};

// Where a version and its first queued attempt come to exist: an upload, the seed, or a
// revised PDF. The rest of the ledger takes over from the queued attempt.
export function createUploads(db: Database) {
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

		// A revised PDF for an existing document: the next version number and a queued
		// attempt. Refused while the current version is still queued or extracting (D23,
		// the brief's "reject"); the document row lock serialises concurrent uploads.
		async createVersion(
			documentId: string,
			file: { filename: string; bytes: Buffer },
		): Promise<(VersionRef & { attemptId: string; number: number }) | "missing" | "busy"> {
			return await db.transaction(async (tx) => {
				const [owner] = await tx
					.select({ id: document.id })
					.from(document)
					.where(eq(document.id, documentId))
					.for("update");

				if (owner === undefined) {
					return "missing";
				}

				const [latest] = await tx
					.select({ number: documentVersion.number, status: documentVersion.status })
					.from(documentVersion)
					.where(eq(documentVersion.documentId, documentId))
					.orderBy(desc(documentVersion.number))
					.limit(1);

				if (latest?.status === "queued" || latest?.status === "extracting") {
					return "busy";
				}

				const number = (latest?.number ?? 0) + 1;

				const [version] = await tx
					.insert(documentVersion)
					.values({
						documentId,
						number,
						originalFilename: file.filename,
						byteSize: file.bytes.byteLength,
						sha256: createHash("sha256").update(file.bytes).digest("hex"),
					})
					.returning({ id: documentVersion.id });

				if (!version) {
					throw new Error("inserting the version returned no row");
				}

				await tx.insert(versionFile).values({ versionId: version.id, bytes: file.bytes });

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

				return { documentId, versionId: version.id, attemptId: attempt.id, number };
			});
		},
	};
}
