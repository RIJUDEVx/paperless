export type GapKind = "not_found" | "evidence_not_verbatim" | "value_not_in_evidence" | "invalid_type" | "not_returned";

// What a gap tells the reviewer (GLOSSARY.md "Gap class").
export type GapClass = "absent" | "unproven" | "unanswered";

const GAP_CLASSES = {
	not_found: "absent",
	evidence_not_verbatim: "unproven",
	value_not_in_evidence: "unproven",
	invalid_type: "unproven",
	not_returned: "unanswered",
} as const satisfies Record<GapKind, GapClass>;

export function gapClass(kind: GapKind): GapClass {
	return GAP_CLASSES[kind];
}
