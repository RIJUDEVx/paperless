import type { EvidenceLocation, ExtractionStatus, FailureKind, GapKind } from "@paperless/db/domain";
import type { GapClass } from "@paperless/extraction";

// The shapes the API returns (docs/plan/slice-1.md §4).

export type FailedAction = "resume" | "retry" | "upload_new";

export type ReviewProgress = {
	pending: number;
	approved: number;
	corrected: number;
	carriedOver: number;
	gaps: Record<GapClass, number>;
	total: number;
};

export type ValueView = {
	id: string;
	field: string;
	fieldType: string;
	value: string | null;
	llmValue: string | null;
	evidence: string | null;
	gap: { class: GapClass; kind: GapKind; reason: string } | null;
	ambiguous: boolean;
	locations: EvidenceLocation[];
};

export type VersionSummary = {
	id: string;
	number: number;
	status: ExtractionStatus;
	failureKind: FailureKind | null;
	failureReason: string | null;
	action: FailedAction | null;
	provider: string | null;
	model: string | null;
	createdAt: string;
	updatedAt: string;
};

export type DocumentSummary = {
	id: string;
	type: string;
	title: string;
	currentVersion: VersionSummary;
	progress: ReviewProgress;
	updatedAt: string;
};

export type DocumentView = Omit<DocumentSummary, "progress"> & {
	values: ValueView[];
	versions: { id: string; number: number; status: ExtractionStatus; createdAt: string }[];
	progress: ReviewProgress;
};
