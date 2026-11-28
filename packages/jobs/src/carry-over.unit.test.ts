import { describe, expect, it } from "vitest";

import { matchPrevious } from "#/carry-over.ts";

// The halves of the carry-over rule (ADR-0005) the real pipeline cannot reach on its own:
// the value check makes "same evidence, different value" rare, and a gap's kind can
// change while both sides have no evidence. The integration suite covers the rest.
const previous = { id: "p", field: "vacancy_rate", value: "4.2", evidence: "declined to 4.2%", gapKind: null };

const texts = { current: "", previous: "" };

describe("matchPrevious", () => {
	it.each([
		["the same evidence and value", { value: "4.2", evidence: "declined  to\n4.2%", gapKind: null }, false],
		["the same evidence, a different value", { value: "4.9", evidence: "declined to 4.2%", gapKind: null }, true],
		["the same value, different evidence", { value: "4.2", evidence: "vacancy of 4.2%", gapKind: null }, true],
		["a value that became a gap", { value: null, evidence: null, gapKind: "not_found" }, true],
	])("marks %s as changed: %s", (_case, current, changed) => {
		expect(matchPrevious({ field: "vacancy_rate", ...current }, previous, texts)).toStrictEqual({
			previousValueId: "p",
			changed,
		});
	});

	it("marks a gap whose kind changed as changed, and an identical gap as unchanged", () => {
		const gap = { id: "g", field: "median_household_income", value: null, evidence: null, gapKind: "not_found" };

		expect(matchPrevious({ ...gap, gapKind: "evidence_not_verbatim" }, gap, texts).changed).toBe(true);
		expect(matchPrevious(gap, gap, texts).changed).toBe(false);
	});

	it("has nothing to compare for a first version", () => {
		expect(matchPrevious({ field: "x", value: "1", evidence: "1", gapKind: null }, undefined, texts)).toStrictEqual({
			previousValueId: null,
			changed: null,
		});
	});
});
