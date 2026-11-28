import { sql } from "drizzle-orm";
import {
	boolean,
	customType,
	index,
	integer,
	jsonb,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// The brief's three document types; `fixtures/expected-fields.json` lists their fields.
export const DOCUMENT_TYPES = ["invoice", "lease", "market_report"] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

// The four extraction statuses the brief names; the API exposes them as-is.
export const EXTRACTION_STATUSES = ["queued", "extracting", "extracted", "failed"] as const;

export type ExtractionStatus = (typeof EXTRACTION_STATUSES)[number];

export const FAILURE_KINDS = [
	"interrupted",
	"parse",
	"llm_timeout",
	"llm_error",
	"invalid_output",
	"internal",
] as const;

export type FailureKind = (typeof FAILURE_KINDS)[number];

// Internal to the job ledger (ADR-0002); never shown to reviewers directly.
export const ATTEMPT_STATES = ["queued", "running", "succeeded", "failed", "abandoned"] as const;

export type AttemptState = (typeof ATTEMPT_STATES)[number];

export const GAP_KINDS = [
	"not_found",
	"evidence_not_verbatim",
	"value_not_in_evidence",
	"invalid_type",
	"not_returned",
] as const;

export type GapKind = (typeof GAP_KINDS)[number];

export const FIELD_TYPES = ["string", "date", "money", "number", "percent"] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
	dataType: () => "bytea",
});

// One parsed-text item: its raw character range in `parsed_text` and its box on the page.
export type TextItem = {
	page: number;
	start: number;
	end: number;
	x: number;
	y: number;
	w: number;
	h: number;
};

export type PageSize = { width: number; height: number };

// Where one match of a value's evidence sits: raw range plus one box per line, as page fractions.
export type EvidenceLocation = {
	start: number;
	end: number;
	boxes: { page: number; x: number; y: number; w: number; h: number }[];
};

const timestamps = {
	createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
};

export const document = pgTable("document", {
	// Manifest ids (`doc-invoice-001`) for seeded documents, uuids for uploads.
	id: text("id").primaryKey(),
	type: text("type", { enum: DOCUMENT_TYPES }).notNull(),
	title: text("title").notNull(),
	...timestamps,
});

export const documentVersion = pgTable(
	"document_version",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		documentId: text("document_id")
			.notNull()
			.references(() => document.id),
		number: integer("number").notNull(),
		status: text("status", { enum: EXTRACTION_STATUSES }).notNull().default("queued"),
		failureKind: text("failure_kind", { enum: FAILURE_KINDS }),
		failureReason: text("failure_reason"),
		// Checkpoint: written once, right after parsing, and never changed (R16).
		parsedText: text("parsed_text"),
		textItems: jsonb("text_items").$type<TextItem[]>(),
		pageSizes: jsonb("page_sizes").$type<PageSize[]>(),
		currentAttemptId: uuid("current_attempt_id"),
		originalFilename: text("original_filename").notNull(),
		byteSize: integer("byte_size").notNull(),
		sha256: text("sha256").notNull(),
		...timestamps,
		updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("document_version_number_idx").on(table.documentId, table.number),
		index("document_version_updated_at_idx").on(table.updatedAt),
		index("document_version_status_idx").on(table.status),
	],
);

// PDF bytes live apart from version metadata so no list or detail query drags them along (ADR-0003).
export const versionFile = pgTable("version_file", {
	versionId: uuid("version_id")
		.primaryKey()
		.references(() => documentVersion.id),
	bytes: bytea("bytes").notNull(),
});

export const extractionAttempt = pgTable(
	"extraction_attempt",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		versionId: uuid("version_id")
			.notNull()
			.references(() => documentVersion.id),
		attemptNo: integer("attempt_no").notNull(),
		state: text("state", { enum: ATTEMPT_STATES }).notNull().default("queued"),
		resumedFromAttemptId: uuid("resumed_from_attempt_id"),
		claimToken: uuid("claim_token"),
		leaseUntil: timestamp("lease_until", { withTimezone: true }),
		workerId: text("worker_id"),
		errorKind: text("error_kind", { enum: FAILURE_KINDS }),
		error: text("error"),
		prompt: text("prompt"),
		rawResponse: text("raw_response"),
		// True when `raw_response` is a complete, schema-valid reply a later attempt may reuse.
		responseReusable: boolean("response_reusable").notNull().default(false),
		reusedResponseFromAttemptId: uuid("reused_response_from_attempt_id"),
		provider: text("provider"),
		model: text("model"),
		usage: jsonb("usage").$type<Record<string, number | null | undefined>>(),
		enqueuedAt: timestamp("enqueued_at", { withTimezone: true }),
		startedAt: timestamp("started_at", { withTimezone: true }),
		finishedAt: timestamp("finished_at", { withTimezone: true }),
		...timestamps,
	},
	(table) => [
		uniqueIndex("extraction_attempt_no_idx").on(table.versionId, table.attemptNo),
		// At most one live attempt per version (ADR-0002).
		uniqueIndex("extraction_attempt_live_idx")
			.on(table.versionId)
			.where(sql`${table.state} in ('queued', 'running')`),
		index("extraction_attempt_state_idx").on(table.state),
	],
);

export const value = pgTable(
	"value",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		versionId: uuid("version_id")
			.notNull()
			.references(() => documentVersion.id),
		attemptId: uuid("attempt_id")
			.notNull()
			.references(() => extractionAttempt.id),
		field: text("field").notNull(),
		fieldType: text("field_type", { enum: FIELD_TYPES }).notNull(),
		// Canonical per type: money "6126.45", date ISO, percent "4.2", number "24".
		value: text("value"),
		llmValue: text("llm_value"),
		evidence: text("evidence"),
		gapKind: text("gap_kind", { enum: GAP_KINDS }),
		gapReason: text("gap_reason"),
		ambiguous: boolean("ambiguous").notNull().default(false),
		locations: jsonb("locations").$type<EvidenceLocation[]>().notNull().default([]),
		// The same field in the newest earlier extracted version, when there is one.
		previousValueId: uuid("previous_value_id").references((): AnyPgColumn => value.id),
		// Whether the evidence or the value differs from the previous value (ADR-0005);
		// null when there is no previous value.
		changed: boolean("changed"),
		...timestamps,
	},
	// One set of values per version, whatever the number of attempts (R11).
	(table) => [uniqueIndex("value_version_field_idx").on(table.versionId, table.field)],
);

export const REVIEW_VERDICTS = ["approved", "corrected"] as const;

export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

// A reviewer's verdict on one value. Append-only: a value's latest review is its current
// one, and earlier reviews stay as history. A correction sits beside the extracted value,
// never replacing it (D22). A carried-over review copies an earlier version's review and
// points at it.
export const review = pgTable(
	"review",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		valueId: uuid("value_id")
			.notNull()
			.references(() => value.id),
		verdict: text("verdict", { enum: REVIEW_VERDICTS }).notNull(),
		correctedValue: text("corrected_value"),
		note: text("note"),
		reviewerId: text("reviewer_id").notNull(),
		reviewerName: text("reviewer_name").notNull(),
		carriedFromReviewId: uuid("carried_from_review_id").references((): AnyPgColumn => review.id),
		...timestamps,
	},
	(table) => [index("review_value_idx").on(table.valueId, table.createdAt)],
);
