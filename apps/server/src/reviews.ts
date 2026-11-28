import type { Database } from "@paperless/db";
import { document, documentVersion, review, value } from "@paperless/db/domain";
import { desc, eq, sql } from "drizzle-orm";
import * as v from "valibot";

// A reviewer's verdict on a value (GLOSSARY.md "Review"): an approval, or a correction
// with a value and an optional note that sits beside the extracted value (D22). Gaps take
// either: approving one confirms the field is absent (D24).

export const reviewInput = v.variant("verdict", [
	v.object({ verdict: v.literal("approve"), note: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(2000))) }),
	v.object({
		verdict: v.literal("correct"),
		value: v.pipe(v.string(), v.trim(), v.nonEmpty("A correction needs a value."), v.maxLength(2000)),
		note: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(2000))),
	}),
]);

export type ReviewInput = v.InferOutput<typeof reviewInput>;

const uuid = v.pipe(v.string(), v.uuid());

export type ReviewOutcome =
	| { ok: true; documentId: string; versionId: string }
	| { ok: false; reason: "missing" | "not_current" };

export function createReviews(db: Database) {
	return {
		// Only the current version is reviewed: an earlier version's reviews are history,
		// and carry-over reads them as they were when the next version was extracted.
		async review(valueId: string, reviewer: { id: string; name: string }, input: ReviewInput): Promise<ReviewOutcome> {
			if (!v.is(uuid, valueId)) {
				return { ok: false, reason: "missing" };
			}

			return await db.transaction(async (tx) => {
				const [target] = await tx
					.select({
						versionId: value.versionId,
						documentId: documentVersion.documentId,
						number: documentVersion.number,
						status: documentVersion.status,
					})
					.from(value)
					.innerJoin(documentVersion, eq(documentVersion.id, value.versionId))
					.where(eq(value.id, valueId));

				if (target === undefined) {
					return { ok: false, reason: "missing" } as const;
				}

				// The same lock createVersion takes, so no new version can commit between this
				// check and the insert below.
				await tx.select({ id: document.id }).from(document).where(eq(document.id, target.documentId)).for("update");

				const [latest] = await tx
					.select({ number: documentVersion.number })
					.from(documentVersion)
					.where(eq(documentVersion.documentId, target.documentId))
					.orderBy(desc(documentVersion.number))
					.limit(1);

				if (latest?.number !== target.number || target.status !== "extracted") {
					return { ok: false, reason: "not_current" } as const;
				}

				await tx.insert(review).values({
					valueId,
					verdict: input.verdict === "approve" ? "approved" : "corrected",
					correctedValue: input.verdict === "correct" ? input.value : null,
					note: input.note === undefined || input.note === "" ? null : input.note,
					reviewerId: reviewer.id,
					reviewerName: reviewer.name,
				});
				// Progress changed: the SSE fallback and other tabs notice through updated_at.
				await tx
					.update(documentVersion)
					.set({ updatedAt: sql`now()` })
					.where(eq(documentVersion.id, target.versionId));

				return { ok: true, documentId: target.documentId, versionId: target.versionId } as const;
			});
		},
	};
}

export type Reviews = ReturnType<typeof createReviews>;
