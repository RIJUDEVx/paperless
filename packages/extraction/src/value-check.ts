import type { FieldType } from "#/fields.ts";
import { normalize } from "#/normalize.ts";

// The value check (ADR-0004): a value must be readable from its own evidence, which
// makes "never calculate" something we enforce rather than ask for.

const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
];

// A number as written: an optional minus (also before a currency sign), then digits.
const NUMBER_TOKEN = /(?<sign>-)?\$?(?<digits>\d[\d,]*(?:\.\d+)?)/gu;

// Full month names and their usual abbreviations ("Sept", "Sep.", "Mar").
const MONTH_PATTERN = MONTHS.map(
	(month) => `${month.slice(0, 3)}(?:${month.slice(3)}|${month === "september" ? "t" : ""})?`,
).join("|");

const ORDINAL = "(?:st|nd|rd|th)?";
const ISO_DATE = /\b(?<year>\d{4})-(?<month>\d{1,2})-(?<day>\d{1,2})\b/gu;

const MONTH_DAY_YEAR = new RegExp(
	`\\b(?<monthName>${MONTH_PATTERN})\\.?\\s+(?<day>\\d{1,2})${ORDINAL},?\\s+(?<year>\\d{4})\\b`,
	"giu",
);

const DAY_MONTH_YEAR = new RegExp(
	`\\b(?<day>\\d{1,2})${ORDINAL}\\s+(?:of\\s+)?(?<monthName>${MONTH_PATTERN})\\.?,?\\s+(?<year>\\d{4})\\b`,
	"giu",
);

const US_DATE = /\b(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{4})\b/gu;
const PLAIN_NUMBER = /^-?\d+(?:\.\d+)?$/u;
const NUMBER_NOISE = /[$,\s%]|USD|percent/giu;

function toIso(groups: Record<string, string | undefined> | undefined): string | null {
	const year = Number(groups?.year);

	const month =
		groups?.monthName === undefined
			? Number(groups?.month)
			: MONTHS.findIndex((name) => name.startsWith(groups.monthName?.slice(0, 3).toLowerCase() ?? "")) + 1;

	const day = Number(groups?.day);
	const date = new Date(Date.UTC(year, month - 1, day));

	if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
		return null;
	}

	return date.toISOString().slice(0, 10);
}

// Every date written in the text, in any form ADR-0004 accepts, as ISO strings.
function datesIn(text: string): string[] {
	const dates: string[] = [];

	for (const pattern of [ISO_DATE, MONTH_DAY_YEAR, DAY_MONTH_YEAR, US_DATE]) {
		for (const match of text.matchAll(pattern)) {
			const iso = toIso(match.groups);

			if (iso !== null) {
				dates.push(iso);
			}
		}
	}

	return dates;
}

function numbersIn(text: string): number[] {
	return Array.from(text.replaceAll("\u2212", "-").matchAll(NUMBER_TOKEN), (match) => {
		const magnitude = Number((match.groups?.digits ?? "").replaceAll(",", ""));

		return match.groups?.sign === undefined ? magnitude : -magnitude;
	});
}

// Turns the model's value into the stored canonical form, or null when it is not a
// value of the field's type: money "6126.45", percent "4.2", number "24", date ISO.
export function canonicalize(type: FieldType, raw: string): string | null {
	const trimmed = raw.trim();

	if (trimmed.length === 0) {
		return null;
	}

	if (type === "string") {
		return trimmed;
	}

	if (type === "date") {
		return datesIn(trimmed)[0] ?? null;
	}

	const cleaned = trimmed.replaceAll(NUMBER_NOISE, "");

	if (!PLAIN_NUMBER.test(cleaned)) {
		return null;
	}

	return type === "money" ? Number(cleaned).toFixed(2) : String(Number(cleaned));
}

// Whether the canonical value can be read from its own evidence. Numbers compare as
// whole numeric tokens, so `4` never passes on `4.2%` and `235` never on `$2,350.00`.
export function valueInEvidence(type: FieldType, canonical: string, evidence: string): boolean {
	if (type === "string") {
		return normalize(evidence).text.toLowerCase().includes(normalize(canonical).text.toLowerCase());
	}

	if (type === "date") {
		return datesIn(evidence).includes(canonical);
	}

	const target = Number(canonical);

	return numbersIn(evidence).includes(target);
}

// A text value spelled the way its evidence prints it (ADR-0006). The value check ignores case, and a
// model may answer "Meridian" for "MERIDIAN" on one version only, which must not read as a
// change. Other types are already canonical. Spaces stay the model's: a PDF's are unreliable.
export function asPrinted(type: FieldType, canonical: string, evidence: string): string {
	if (type !== "string") {
		return canonical;
	}

	const spaced = canonical.normalize("NFKC").replaceAll(/\s+/gu, " ").trim();
	const needle = normalize(spaced);
	const printed = normalize(evidence).text;
	const at = printed.toLowerCase().indexOf(needle.text.toLowerCase());

	if (at === -1 || printed.toLowerCase().length !== printed.length) {
		return canonical;
	}

	const characters = spaced.split("");

	for (const [index, position] of needle.toRaw.entries()) {
		characters[position] = printed[at + index] ?? characters[position] ?? "";
	}

	return characters.join("");
}
