import { documentVersion, review, value } from "@paperless/db/domain";
import { sameEvidence } from "@paperless/extraction";
import { and, desc, eq, inArray, lt } from "drizzle-orm";

import type { Tx } from "#/fence.ts";

// Carry-over (ADR-0005, ADR-0006): a value of a new version keeps the previous version's review
// only when its evidence and its value are both unchanged. Locations never count: the
// revised invoice moves every line down, and an unchanged field must still carry over. Nor
// does how much of an unchanged passage the model happened to quote.

type Comparable = {
	field: string;
	value: string | null;
	evidence: string | null;
	gapKind: string | null;
};

export type PreviousValue = Comparable & { id: string };

export type Match = {
	previousValueId: string | null;
	// Null when there is no previous value to compare with.
	changed: boolean | null;
};

// `texts` are the two versions' own parsed texts.
export function matchPrevious(
	current: Comparable,
	previous: PreviousValue | undefined,
	texts: { current: string; previous: string },
): Match {
	if (previous === undefined) {
		return { previousValueId: null, changed: null };
	}

	const unchanged =
		current.value === previous.value &&
		current.gapKind === previous.gapKind &&
		sameEvidence(
			{ evidence: current.evidence, text: texts.current },
			{ evidence: previous.evidence, text: texts.previous },
		);

	return { previousValueId: previous.id, changed: !unchanged };
}

// The values of the newest earlier version of the same document that was extracted, by
// field, with both versions' texts: what a new version is compared with (ADR-0005).
export async function previousValues(
	tx: Tx,
	versionId: string,
): Promise<{ values: Map<string, PreviousValue>; texts: { current: string; previous: string } }> {
	const [current] = await tx
		.select({
			documentId: documentVersion.documentId,
			number: documentVersion.number,
			text: documentVersion.parsedText,
		})
		.from(documentVersion)
		.where(eq(documentVersion.id, versionId));

	const none = { values: new Map<string, PreviousValue>(), texts: { current: "", previous: "" } };

	if (current === undefined) {
		return none;
	}

	const [earlier] = await tx
		.select({ id: documentVersion.id, text: documentVersion.parsedText })
		.from(documentVersion)
		.where(
			and(
				eq(documentVersion.documentId, current.documentId),
				eq(documentVersion.status, "extracted"),
				lt(documentVersion.number, current.number),
			),
		)
		.orderBy(desc(documentVersion.number))
		.limit(1);

	if (earlier === undefined) {
		return none;
	}

	const rows = await tx
		.select({ id: value.id, field: value.field, value: value.value, evidence: value.evidence, gapKind: value.gapKind })
		.from(value)
		.where(eq(value.versionId, earlier.id));

	return {
		values: new Map(rows.map((row) => [row.field, row])),
		texts: { current: current.text ?? "", previous: earlier.text ?? "" },
	};
}

// Copies the latest review of each unchanged previous value onto its successor, marked as
// carried over. Changed values get none: they wait for the reviewer, previous review beside.
export async function carryReviews(
	tx: Tx,
	values: { id: string; previousValueId: string | null; changed: boolean | null }[],
): Promise<void> {
	const unchanged = values.filter((each) => each.changed === false && each.previousValueId !== null);
	const previousIds = unchanged.map((each) => each.previousValueId ?? "");

	if (previousIds.length === 0) {
		return;
	}

	const latest = await tx
		.selectDistinctOn([review.valueId])
		.from(review)
		.where(inArray(review.valueId, previousIds))
		.orderBy(review.valueId, desc(review.createdAt), desc(review.id));

	const byValue = new Map(latest.map((each) => [each.valueId, each]));

	const carried = unchanged.flatMap((each) => {
		const earlier = byValue.get(each.previousValueId ?? "");

		return earlier === undefined
			? []
			: [
					{
						valueId: each.id,
						verdict: earlier.verdict,
						correctedValue: earlier.correctedValue,
						note: earlier.note,
						reviewerId: earlier.reviewerId,
						reviewerName: earlier.reviewerName,
						carriedFromReviewId: earlier.id,
					},
				];
	});

	if (carried.length > 0) {
		await tx.insert(review).values(carried);
	}
}
