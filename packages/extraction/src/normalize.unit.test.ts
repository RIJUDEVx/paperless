import { describe, expect, it } from "vitest";

import { findEvidence, normalize } from "#/normalize.ts";

// Deterministic pseudo-random numbers in [0, 1), so a failure reproduces.
function seeded(seed: number): () => number {
	let state = seed;

	return () => {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;

		return state / 2_147_483_648;
	};
}

const ALPHABET = "abcdefghij0123456789$,.:%()\"'- ";
const SPACES = [" ", "  ", "\n", "\t", " ", ""];

const CURLED = new Map([
	['"', "“"],
	["'", "’"],
	["-", "–"],
]);

function pick<T>(items: readonly T[], next: () => number): T | undefined {
	return items[Math.floor(next() * items.length)];
}

describe("normalize and findEvidence", () => {
	it("maps every match back to raw text that normalises to the evidence", () => {
		const next = seeded(42);
		const mismatches: string[] = [];

		for (let run = 0; run < 500; run += 1) {
			const raw = Array.from({ length: 80 }, () => pick(Array.from(ALPHABET), next) ?? "a").join("");
			const from = Math.floor(next() * 60);
			const slice = raw.slice(from, from + 1 + Math.floor(next() * 15));

			// The model's copy: whitespace changed and quotes curled, the same characters otherwise.
			const evidence = Array.from(slice, (char) =>
				char === " " ? (pick(SPACES, next) ?? " ") : (CURLED.get(char) ?? char),
			).join("");

			const wanted = normalize(evidence).text;
			const matches = wanted === "" ? [{ start: 0, end: 0 }] : findEvidence(normalize(raw), evidence);

			if (
				matches.length === 0 ||
				matches.some(({ start, end }) => wanted !== "" && normalize(raw.slice(start, end)).text !== wanted)
			) {
				mismatches.push(JSON.stringify({ raw, evidence }));
			}
		}

		expect(mismatches).toStrictEqual([]);
	});

	it("finds nothing for evidence made only of whitespace", () => {
		expect(findEvidence(normalize("Total Due: $5"), " \n ")).toStrictEqual([]);
	});
});
