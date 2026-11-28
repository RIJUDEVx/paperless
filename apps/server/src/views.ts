import type { ExtractionStatus, FailureKind } from "@paperless/db/domain";
import type { GapClass } from "@paperless/extraction";
// The shapes the API returns (docs/plan/slice-1.md §4).

import type { ValueView } from "#/value-views.ts";

export type FailedAction = "resume" | "retry" | "upload_new";

export type ReviewProgress = {
	pending: number;
	approved: number;
	corrected: number;
	carriedOver: number;
	gaps: Record<GapClass, number>;
	total: number;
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
