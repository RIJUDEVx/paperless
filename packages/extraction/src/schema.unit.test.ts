import { valibotSchema } from "@ai-sdk/valibot";
import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { DOCUMENT_TYPES } from "#/fields.ts";
import { answerSchema } from "#/schema.ts";

// Anthropic's or OpenAI's strict structured output rejects these keywords. The emulator may accept
// them, so only this guard catches a schema change that would break the real provider.
const BANNED = /"(?:oneOf|allOf|not|pattern|format|minimum|maximum|minLength|maxLength|\$ref)"\s*:/u;

type SchemaNode = {
	type?: unknown;
	additionalProperties?: unknown;
	required?: string[];
	properties?: Record<string, SchemaNode>;
	anyOf?: SchemaNode[];
};

const schemaNode: v.GenericSchema<SchemaNode> = v.looseObject({
	type: v.optional(v.unknown()),
	additionalProperties: v.optional(v.unknown()),
	required: v.optional(v.array(v.string())),
	properties: v.optional(
		v.record(
			v.string(),
			v.lazy(() => schemaNode),
		),
	),
	anyOf: v.optional(v.array(v.lazy(() => schemaNode))),
});

function objectNodes(node: SchemaNode): SchemaNode[] {
	const children = [...Object.values(node.properties ?? {}), ...(node.anyOf ?? [])];

	return [node, ...children.flatMap((child) => objectNodes(child))].filter((each) => each.type === "object");
}

function sorted(keys: string[]): string {
	return keys.toSorted((a, b) => a.localeCompare(b)).join(",");
}

describe("answer schema", () => {
	it.each(DOCUMENT_TYPES)("stays inside the providers' strict subset for %s", async (type) => {
		const json = JSON.stringify(await valibotSchema(answerSchema(type)).jsonSchema);

		const loose = objectNodes(v.parse(schemaNode, JSON.parse(json))).filter(
			(node) =>
				node.additionalProperties !== false ||
				sorted(node.required ?? []) !== sorted(Object.keys(node.properties ?? {})),
		);

		expect(json).not.toMatch(BANNED);
		expect(loose).toStrictEqual([]);
	});
});
