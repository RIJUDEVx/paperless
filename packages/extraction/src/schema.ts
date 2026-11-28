import * as v from "valibot";

import { FIELDS } from "#/fields.ts";
import type { DocumentType } from "#/fields.ts";

// One entry per field, every property required and nullable rather than optional:
// Anthropic's and OpenAI's strict structured outputs reject optional properties, `oneOf` unions and
// string or number constraints, so all typing happens in code afterwards.
const fieldAnswer = v.strictObject({
	found: v.boolean(),
	value: v.nullable(v.string()),
	evidence: v.nullable(v.string()),
	gap_reason: v.nullable(v.string()),
});

export type FieldAnswer = v.InferOutput<typeof fieldAnswer>;

export function answerSchema(type: DocumentType) {
	return v.strictObject(Object.fromEntries(FIELDS[type].map((spec) => [spec.field, fieldAnswer])));
}

// Parses a stored raw response against the type's schema, to reuse a complete response
// an earlier, interrupted attempt saved (a checkpoint). Null when it does not parse.
export function parseStoredResponse(type: DocumentType, rawResponse: string): Record<string, FieldAnswer> | null {
	try {
		const result = v.safeParse(answerSchema(type), JSON.parse(rawResponse));

		return result.success ? result.output : null;
	} catch {
		return null;
	}
}
