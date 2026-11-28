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

type Quoted = { evidence: string | null; text: string };

// Whether a value's evidence is unchanged between two versions (ADR-0005), ignoring exactly
// what the verbatim check ignores and never looking at location. Either the quotes are the
// same, or each one stands in both texts: the document kept both passages, and only the
// model's choice of words to quote differs.
export function sameEvidence(a: Quoted, b: Quoted): boolean {
	if (a.evidence === null || b.evidence === null) {
		return a.evidence === b.evidence;
	}

	const [quoteA, quoteB] = [normalize(a.evidence).text, normalize(b.evidence).text];

	if (quoteA === quoteB) {
		return true;
	}

	if (quoteA === "" || quoteB === "") {
		return false;
	}

	const [textA, textB] = [normalize(a.text).text, normalize(b.text).text];

	return [quoteA, quoteB].every((quote) => textA.includes(quote) && textB.includes(quote));
}
