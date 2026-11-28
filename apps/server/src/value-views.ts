import type { EvidenceLocation, GapKind } from "@paperless/db/domain";
import type { GapClass } from "@paperless/extraction";

// One value as the API returns it, with its review and the previous version's value.

export type ValueStatus = "pending" | "approved" | "corrected" | "carried_over";

export type ReviewView = {
	verdict: "approved" | "corrected";
	correctedValue: string | null;
	note: string | null;
	reviewer: string;
	createdAt: string;
	// Copied from the previous version because the evidence and value did not change.
	carried: boolean;
};

export type PreviousValueView = {
	value: string | null;
	evidence: string | null;
	gap: { class: GapClass; kind: GapKind; reason: string } | null;
	review: ReviewView | null;
};

export type ValueView = {
	id: string;
	status: ValueStatus;
	review: ReviewView | null;
	// Whether the evidence or value differs from the previous version; null for version 1.
	changed: boolean | null;
	// The same field in the previous extracted version, shown beside a changed value.
	previous: PreviousValueView | null;
	field: string;
	fieldType: string;
	value: string | null;
	llmValue: string | null;
	evidence: string | null;
	gap: { class: GapClass; kind: GapKind; reason: string } | null;
	ambiguous: boolean;
	locations: EvidenceLocation[];
};
