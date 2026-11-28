import type { Database } from "@paperless/db";
import { document, documentVersion, extractionAttempt, review, value, versionFile } from "@paperless/db/domain";
import type { EvidenceLocation, ExtractionStatus, FailureKind, GapKind } from "@paperless/db/domain";
import { FIELDS, gapClass } from "@paperless/extraction";
import type { GapClass } from "@paperless/extraction";
import { asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import * as v from "valibot";

import type { ReviewView, ValueStatus, ValueView } from "#/value-views.ts";
import type { DocumentSummary, DocumentView, FailedAction, ReviewProgress, VersionSummary } from "#/views.ts";

// Every shape the API returns, read from Postgres. Queries name their columns, so no
// list, detail or snapshot ever reads PDF bytes or parsed text by accident (ADR-0003).

// Version ids are uuids; anything else names no version (404), never a database error.
const uuid = v.pipe(v.string(), v.uuid());

// Values are shown in the order the brief's expected-fields.json lists their fields.
const FIELD_ORDER = new Map(
	Object.values(FIELDS).flatMap((specs) => specs.map((spec, index) => [spec.field, index] as const)),
);

// What a failed screen offers: resume after an interruption, a new upload when the PDF
// itself cannot be read, a plain retry otherwise.
function actionFor(status: ExtractionStatus, failureKind: FailureKind | null): FailedAction | null {
	if (status !== "failed") {
		return null;
	}

	if (failureKind === "interrupted") {
		return "resume";
	}

	return failureKind === "parse" ? "upload_new" : "retry";
}

// Slice 1 has no reviews yet, so every value of an extracted version is pending.
type ReviewRow = typeof review.$inferSelect;

function statusOf(latest: ReviewRow | null): ValueStatus {
	if (latest === null) {
		return "pending";
	}

	return latest.carriedFromReviewId === null ? latest.verdict : "carried_over";
}

function toReviewView(latest: ReviewRow | null): ReviewView | null {
	return latest === null
		? null
		: {
				verdict: latest.verdict,
				correctedValue: latest.correctedValue,
				note: latest.note,
				reviewer: latest.reviewerName,
				createdAt: latest.createdAt.toISOString(),
				carried: latest.carriedFromReviewId !== null,
			};
}

// The four review counts partition the values; gaps are also counted by class.
function progressOf(values: { row: { gapKind: GapKind | null }; review: ReviewRow | null }[]): ReviewProgress {
	const gaps: Record<GapClass, number> = { absent: 0, unproven: 0, unanswered: 0 };
	const counts = { pending: 0, approved: 0, corrected: 0, carried_over: 0 };

	for (const each of values) {
		counts[statusOf(each.review)] += 1;

		if (each.row.gapKind !== null) {
			gaps[gapClass(each.row.gapKind)] += 1;
		}
	}

	return {
		pending: counts.pending,
		approved: counts.approved,
		corrected: counts.corrected,
		carriedOver: counts.carried_over,
		gaps,
		total: values.length,
	};
}

// Failed first, then work in progress, then work waiting for a reviewer, then done.
function attentionRank(summary: DocumentSummary): number {
	const { status } = summary.currentVersion;

	if (status === "failed") {
		return 0;
	}

	if (status === "queued" || status === "extracting") {
		return 1;
	}

	return summary.progress.pending > 0 ? 2 : 3;
}

const versionColumns = {
	id: documentVersion.id,
	documentId: documentVersion.documentId,
	number: documentVersion.number,
	status: documentVersion.status,
	failureKind: documentVersion.failureKind,
	failureReason: documentVersion.failureReason,
	currentAttemptId: documentVersion.currentAttemptId,
	createdAt: documentVersion.createdAt,
	updatedAt: documentVersion.updatedAt,
};

const valueColumns = {
	id: value.id,
	versionId: value.versionId,
	field: value.field,
	fieldType: value.fieldType,
	value: value.value,
	llmValue: value.llmValue,
	evidence: value.evidence,
	gapKind: value.gapKind,
	gapReason: value.gapReason,
	ambiguous: value.ambiguous,
	locations: value.locations,
	changed: value.changed,
};

type ValueRow = {
	id: string;
	field: string;
	fieldType: string;
	value: string | null;
	llmValue: string | null;
	evidence: string | null;
	gapKind: GapKind | null;
	gapReason: string | null;
	ambiguous: boolean;
	locations: EvidenceLocation[];
	changed: boolean | null;
};

type EnrichedValue = {
	row: ValueRow;
	review: ReviewRow | null;
	previous: { row: ValueRow; review: ReviewRow | null } | null;
};

function gapOf(row: ValueRow): ValueView["gap"] {
	return row.gapKind === null ? null : { class: gapClass(row.gapKind), kind: row.gapKind, reason: row.gapReason ?? "" };
}

function toValueView({ row, review: latest, previous }: EnrichedValue): ValueView {
	return {
		id: row.id,
		status: statusOf(latest),
		review: toReviewView(latest),
		changed: row.changed,
		previous:
			previous === null
				? null
				: {
						value: previous.row.value,
						evidence: previous.row.evidence,
						gap: gapOf(previous.row),
						review: toReviewView(previous.review),
					},
		field: row.field,
		fieldType: row.fieldType,
		value: row.value,
		llmValue: row.llmValue,
		evidence: row.evidence,
		gap: gapOf(row),
		ambiguous: row.ambiguous,
		locations: row.locations,
	};
}

export function createReadModel(db: Database) {
	// The newest version of each requested document (current version = highest number).
	async function currentVersions(documentIds?: string[]) {
		const rows = await db
			.selectDistinctOn([documentVersion.documentId], versionColumns)
			.from(documentVersion)
			.where(documentIds === undefined ? undefined : inArray(documentVersion.documentId, documentIds))
			.orderBy(documentVersion.documentId, desc(documentVersion.number));

		const attemptIds = rows.map((row) => row.currentAttemptId).filter((id): id is string => id !== null);

		const attempts =
			attemptIds.length === 0
				? []
				: await db
						.select({ id: extractionAttempt.id, provider: extractionAttempt.provider, model: extractionAttempt.model })
						.from(extractionAttempt)
						.where(inArray(extractionAttempt.id, attemptIds));

		const byAttempt = new Map(attempts.map((attempt) => [attempt.id, attempt]));

		return rows.map((row) => {
			const attempt = row.currentAttemptId === null ? undefined : byAttempt.get(row.currentAttemptId);

			return {
				documentId: row.documentId,
				summary: {
					id: row.id,
					number: row.number,
					status: row.status,
					failureKind: row.failureKind,
					failureReason: row.failureReason,
					action: actionFor(row.status, row.failureKind),
					provider: attempt?.provider ?? null,
					model: attempt?.model ?? null,
					createdAt: row.createdAt.toISOString(),
					updatedAt: row.updatedAt.toISOString(),
				} satisfies VersionSummary,
			};
		});
	}

	// Each value with its latest review, and the previous version's value with its review.
	async function valuesOf(versionIds: string[]): Promise<(EnrichedValue & { versionId: string })[]> {
		if (versionIds.length === 0) {
			return [];
		}

		const rows = await db
			.select({ ...valueColumns, previousValueId: value.previousValueId })
			.from(value)
			.where(inArray(value.versionId, versionIds));

		const previousIds = rows.map((row) => row.previousValueId).filter((id): id is string => id !== null);

		const previousRows =
			previousIds.length === 0 ? [] : await db.select(valueColumns).from(value).where(inArray(value.id, previousIds));

		const allIds = [...rows.map((row) => row.id), ...previousIds];

		const latest = await db
			.selectDistinctOn([review.valueId])
			.from(review)
			.where(inArray(review.valueId, allIds))
			.orderBy(review.valueId, desc(review.createdAt), desc(review.id));

		const reviews = new Map(latest.map((each) => [each.valueId, each]));
		const previous = new Map(previousRows.map((row) => [row.id, row]));

		return rows
			.toSorted((a, b) => (FIELD_ORDER.get(a.field) ?? 0) - (FIELD_ORDER.get(b.field) ?? 0))
			.map((row) => {
				const earlier = row.previousValueId === null ? undefined : previous.get(row.previousValueId);

				return {
					versionId: row.versionId,
					row,
					review: reviews.get(row.id) ?? null,
					previous: earlier === undefined ? null : { row: earlier, review: reviews.get(earlier.id) ?? null },
				};
			});
	}

	async function summaries(documentIds?: string[]): Promise<DocumentSummary[]> {
		const docs = await db
			.select({ id: document.id, type: document.type, title: document.title })
			.from(document)
			.where(documentIds === undefined ? undefined : inArray(document.id, documentIds));

		const current = await currentVersions(documentIds);
		const versions = new Map(current.map((row) => [row.documentId, row.summary]));
		const values = await valuesOf(Array.from(versions.values(), (version) => version.id));

		return docs.flatMap((doc) => {
			const currentVersion = versions.get(doc.id);

			if (currentVersion === undefined) {
				return [];
			}

			const own = values.filter((each) => each.versionId === currentVersion.id);

			return [
				{
					id: doc.id,
					type: doc.type,
					title: doc.title,
					currentVersion,
					progress: progressOf(own),
					updatedAt: currentVersion.updatedAt,
				},
			];
		});
	}

	return {
		async listDocuments(): Promise<DocumentSummary[]> {
			const all = await summaries();

			return all.toSorted((a, b) => attentionRank(a) - attentionRank(b) || b.updatedAt.localeCompare(a.updatedAt));
		},

		summaries,

		async getDocument(documentId: string): Promise<DocumentView | null> {
			const [summary] = await summaries([documentId]);

			if (summary === undefined) {
				return null;
			}

			const versions = await db
				.select({
					id: documentVersion.id,
					number: documentVersion.number,
					status: documentVersion.status,
					createdAt: documentVersion.createdAt,
				})
				.from(documentVersion)
				.where(eq(documentVersion.documentId, documentId))
				.orderBy(desc(documentVersion.number));

			const values = summary.currentVersion.status === "extracted" ? await valuesOf([summary.currentVersion.id]) : [];

			return {
				...summary,
				values: values.map((each) => toValueView(each)),
				versions: versions.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
			};
		},

		async getVersion(versionId: string) {
			if (!v.is(uuid, versionId)) {
				return null;
			}

			const [version] = await db
				.select({ ...versionColumns, parsedText: documentVersion.parsedText })
				.from(documentVersion)
				.where(eq(documentVersion.id, versionId));

			if (version === undefined) {
				return null;
			}

			const attempts = await db
				.select({
					id: extractionAttempt.id,
					attemptNo: extractionAttempt.attemptNo,
					state: extractionAttempt.state,
					provider: extractionAttempt.provider,
					model: extractionAttempt.model,
					errorKind: extractionAttempt.errorKind,
					error: extractionAttempt.error,
					prompt: extractionAttempt.prompt,
					rawResponse: extractionAttempt.rawResponse,
					resumedFromAttemptId: extractionAttempt.resumedFromAttemptId,
					reusedResponseFromAttemptId: extractionAttempt.reusedResponseFromAttemptId,
					startedAt: extractionAttempt.startedAt,
					finishedAt: extractionAttempt.finishedAt,
				})
				.from(extractionAttempt)
				.where(eq(extractionAttempt.versionId, versionId))
				.orderBy(asc(extractionAttempt.attemptNo));

			const [newest] = await db
				.select({ number: documentVersion.number })
				.from(documentVersion)
				.where(eq(documentVersion.documentId, version.documentId))
				.orderBy(desc(documentVersion.number))
				.limit(1);

			const isLatest = newest?.number === version.number;
			const values = version.status === "extracted" ? await valuesOf([versionId]) : [];

			// Every review, oldest first: the latest is the value's current one (R20).
			const allReviews =
				values.length === 0
					? []
					: await db
							.select()
							.from(review)
							.where(
								inArray(
									review.valueId,
									values.map((each) => each.row.id),
								),
							)
							.orderBy(asc(review.createdAt), asc(review.id));

			const historyOf = new Map<string, ReviewView[]>();

			for (const one of allReviews) {
				const view = toReviewView(one);

				if (view !== null) {
					historyOf.set(one.valueId, [...(historyOf.get(one.valueId) ?? []), view]);
				}
			}

			return {
				id: version.id,
				documentId: version.documentId,
				number: version.number,
				status: version.status,
				failureKind: version.failureKind,
				failureReason: version.failureReason,
				// Only the latest version can run again, so an older failed one offers nothing.
				action: isLatest ? actionFor(version.status, version.failureKind) : null,
				parsedText: version.parsedText,
				values: values.map((each) => ({
					...toValueView(each),
					history: historyOf.get(each.row.id) ?? [],
				})),
				progress: progressOf(values),
				attempts: attempts.map((attempt) => ({
					...attempt,
					startedAt: attempt.startedAt?.toISOString() ?? null,
					finishedAt: attempt.finishedAt?.toISOString() ?? null,
				})),
			};
		},

		// Postgres's clock, so the fallback compares `updated_at` against the clock that wrote it.
		async databaseNow(): Promise<Date> {
			const result = await db.execute<{ now: Date }>(sql`select now() as now`);

			return new Date(result.rows[0]?.now ?? Date.now());
		},

		// The only query that reads PDF bytes.
		async pdfOf(versionId: string): Promise<Buffer | null> {
			if (!v.is(uuid, versionId)) {
				return null;
			}

			const [row] = await db
				.select({ bytes: versionFile.bytes })
				.from(versionFile)
				.where(eq(versionFile.versionId, versionId));

			return row?.bytes ?? null;
		},

		async versionExists(versionId: string): Promise<boolean> {
			if (!v.is(uuid, versionId)) {
				return false;
			}

			const rows = await db
				.select({ id: documentVersion.id })
				.from(documentVersion)
				.where(eq(documentVersion.id, versionId));

			return rows.length > 0;
		},

		// Documents whose current version changed after `since` (the SSE fallback query).
		async changedSince(since: Date): Promise<{ ids: string[] }> {
			const rows = await db
				.selectDistinct({ documentId: documentVersion.documentId })
				.from(documentVersion)
				.where(gt(documentVersion.updatedAt, since));

			return { ids: rows.map((row) => row.documentId) };
		},
	};
}

export type ReadModel = ReturnType<typeof createReadModel>;
