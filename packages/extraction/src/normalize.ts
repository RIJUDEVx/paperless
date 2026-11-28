// The verbatim check's text form (ADR-0004): NFKC, quote and dash folding, then every
// whitespace character removed. Lease clauses wrap mid-sentence and the invoice pads
// with runs of spaces, so whitespace differences must never decide a match.

const FOLDS = new Map([
	["‘", "'"],
	["’", "'"],
	["‚", "'"],
	["‛", "'"],
	["′", "'"],
	["“", '"'],
	["”", '"'],
	["„", '"'],
	["‟", '"'],
	["″", '"'],
	["‐", "-"],
	["‑", "-"],
	["‒", "-"],
	["–", "-"],
	["—", "-"],
	["―", "-"],
	["−", "-"],
]);

const WHITESPACE = /\s/u;

export type Normalized = {
	text: string;
	// For each character of `text`, the index of the raw character it came from.
	toRaw: number[];
};

export function normalize(raw: string): Normalized {
	let text = "";
	const toRaw: number[] = [];

	for (let index = 0; index < raw.length; index += 1) {
		const char = raw[index] ?? "";
		const folded = (FOLDS.get(char) ?? char).normalize("NFKC");

		for (const out of folded) {
			if (!WHITESPACE.test(out)) {
				text += out;
				toRaw.push(index);
			}
		}
	}

	return { text, toRaw };
}

// Every place the evidence occurs in the parsed text, as raw [start, end) ranges.
export function findEvidence(parsed: Normalized, evidence: string): { start: number; end: number }[] {
	const needle = normalize(evidence).text;

	if (needle.length === 0) {
		return [];
	}

	const ranges: { start: number; end: number }[] = [];
	let at = parsed.text.indexOf(needle);

	while (at !== -1) {
		const start = parsed.toRaw[at] ?? 0;
		const end = (parsed.toRaw[at + needle.length - 1] ?? start) + 1;
		ranges.push({ start, end });
		at = parsed.text.indexOf(needle, at + 1);
	}

	return ranges;
}

// Whether two pieces of evidence are the same passage, ignoring exactly what the verbatim
// check ignores. Carry-over compares evidence this way, never by location (ADR-0005).
export function sameEvidence(a: string | null, b: string | null): boolean {
	return a === null || b === null ? a === b : normalize(a).text === normalize(b).text;
}
