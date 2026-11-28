import type { LlmConfig } from "#/config.ts";
import { ExtractionError } from "#/error.ts";
import { FIELDS } from "#/fields.ts";
import type { DocumentType, FieldType } from "#/fields.ts";
import type { GapKind } from "#/gaps.ts";
import { buildPrompt, callLlm } from "#/llm.ts";
import { locate } from "#/locate.ts";
import type { EvidenceLocation } from "#/locate.ts";
import { findEvidence, normalize } from "#/normalize.ts";
import type { ParsedPdf } from "#/parse.ts";
import { parseStoredResponse } from "#/schema.ts";
import type { FieldAnswer } from "#/schema.ts";
import { asPrinted, canonicalize, valueInEvidence } from "#/value-check.ts";

// The stored ambiguity cap: a short quote can match many times.
const MAX_LOCATIONS = 5;

export type ExtractedValue = {
	field: string;
	fieldType: FieldType;
	value: string | null;
	llmValue: string | null;
	evidence: string | null;
	gapKind: GapKind | null;
	gapReason: string | null;
	ambiguous: boolean;
	locations: EvidenceLocation[];
};

export type Extraction = {
	values: ExtractedValue[];
	prompt: string;
	rawResponse: string;
	provider: string;
	model: string;
	usage: Record<string, number | undefined>;
	reusedResponse: boolean;
};

export type ExtractInput = {
	parsed: ParsedPdf;
	documentType: DocumentType;
	llm: LlmConfig;
	signal?: AbortSignal;
	// A complete raw response saved by an earlier attempt; when it parses, no LLM call is made.
	reuseResponse?: string | null;
	// Called before the LLM call, so the prompt is stored even if the call never returns.
	onPrompt?: (prompt: { prompt: string; provider: string; model: string }) => Promise<void>;
	// Called as soon as a complete response arrives, before any checking.
	onResponse?: (response: { rawResponse: string; usage: Record<string, number | undefined> }) => Promise<void>;
};

function gap(field: string, fieldType: FieldType, kind: GapKind, reason: string, answer?: FieldAnswer): ExtractedValue {
	return {
		field,
		fieldType,
		value: null,
		llmValue: answer?.value ?? null,
		evidence: answer?.evidence ?? null,
		gapKind: kind,
		gapReason: reason,
		ambiguous: false,
		locations: [],
	};
}

// Turns the model's answers into values: each one either passes the verbatim check and
// the value check against this version's own text, or becomes a gap with a reason.
export function checkAnswers(
	parsed: ParsedPdf,
	documentType: DocumentType,
	answers: Record<string, FieldAnswer | undefined>,
): ExtractedValue[] {
	const normalized = normalize(parsed.text);

	return FIELDS[documentType].map(({ field, type }) => {
		const answer = answers[field];

		if (!answer) {
			return gap(field, type, "not_returned", "Extraction returned nothing for this field.");
		}

		if (!answer.found || answer.value === null) {
			return gap(field, type, "not_found", answer.gap_reason ?? "Extraction found no such field.", answer);
		}

		// A value with no quote is a claim nothing backs: unproven, not absent.
		if (answer.evidence === null) {
			return gap(field, type, "evidence_not_verbatim", "Extraction gave a value but quoted no evidence.", answer);
		}

		const matches = findEvidence(normalized, answer.evidence);

		if (matches.length === 0) {
			return gap(
				field,
				type,
				"evidence_not_verbatim",
				"The quoted evidence does not appear in the document text.",
				answer,
			);
		}

		const canonical = canonicalize(type, answer.value);

		if (canonical === null) {
			return gap(field, type, "invalid_type", `"${answer.value}" is not a valid ${type}.`, answer);
		}

		if (!valueInEvidence(type, canonical, answer.evidence)) {
			return gap(field, type, "value_not_in_evidence", `"${answer.value}" cannot be read from its evidence.`, answer);
		}

		return {
			field,
			fieldType: type,
			value: asPrinted(type, canonical, answer.evidence),
			llmValue: answer.value,
			evidence: answer.evidence,
			gapKind: null,
			gapReason: null,
			ambiguous: matches.length > 1,
			locations: matches.slice(0, MAX_LOCATIONS).map((range) => locate(range, parsed.items, parsed.pageSizes)),
		};
	});
}

export async function extractValues(input: ExtractInput): Promise<Extraction> {
	const { parsed, documentType, llm } = input;
	const request = buildPrompt(documentType, parsed.text);
	const prompt = `${request.instructions}\n\n${request.prompt}`;
	const stored = input.reuseResponse ?? "";
	const reused = stored === "" ? null : parseStoredResponse(documentType, stored);

	if (reused !== null) {
		return {
			values: checkAnswers(parsed, documentType, reused),
			prompt,
			rawResponse: stored,
			provider: llm.provider,
			model: llm.model,
			usage: {},
			reusedResponse: true,
		};
	}

	await input.onPrompt?.({ prompt, provider: llm.provider, model: llm.model });

	const answer = await callLlm(llm, documentType, request, input.signal);
	await input.onResponse?.({ rawResponse: answer.rawResponse, usage: answer.usage });

	try {
		return {
			values: checkAnswers(parsed, documentType, answer.answers),
			prompt,
			rawResponse: answer.rawResponse,
			provider: llm.provider,
			model: llm.model,
			usage: answer.usage,
			reusedResponse: false,
		};
	} catch (error) {
		throw new ExtractionError("internal", `Checking the answers failed: ${String(error)}`, {
			prompt,
			rawResponse: answer.rawResponse,
			cause: error,
		});
	}
}
