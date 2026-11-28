import { readFileSync } from "node:fs";

import { extractValues, ExtractionError, FIELDS, llmConfig, parsePdf } from "@paperless/extraction";
import type { DocumentType, ExtractedValue, LlmConfig } from "@paperless/extraction";
import { fixture, fixturesDir, startEmulator } from "@paperless/testkit";
import type { Emulator } from "@paperless/testkit";
import * as valibot from "valibot";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// What the schema always provides.
const BASE = { AI_BASE_URL: "http://localhost:4014", LLM_TIMEOUT_MS: 90_000 };

function byField(values: ExtractedValue[]): Record<string, ExtractedValue> {
	return Object.fromEntries(values.map((value) => [value.field, value]));
}

describe("extraction", () => {
	let emulator: Emulator;
	let llm: LlmConfig;

	beforeAll(async () => {
		emulator = await startEmulator();
		llm = llmConfig({ ...BASE, AI_BASE_URL: emulator.origin });

		return emulator.stop;
	});

	afterEach(async () => {
		await emulator.reset();
	});

	async function extract(file: string, documentType: DocumentType) {
		const parsed = await parsePdf(fixture(file));

		return { parsed, extraction: await extractValues({ parsed, documentType, llm }) };
	}

	describe("extraction against the sample documents", () => {
		it("reads every invoice field, each with evidence located on the page", async () => {
			const { extraction } = await extract("invoice-001.pdf", "invoice");
			const values = byField(extraction.values);

			expect(values.invoice_number?.value).toBe("INV-2025-0847");
			expect(values.issue_date?.value).toBe("2025-09-14");
			expect(values.due_date?.value).toBe("2025-10-14");
			expect(values.vendor_name?.value).toBe("MERIDIAN OFFICE SUPPLIES LLC");
			expect(values.total_amount?.value).toBe("5230.29");
			expect(extraction.values.every((value) => value.gapKind === null && value.locations[0]?.boxes.length === 1)).toBe(
				true,
			);
			expect(extraction.prompt).toContain("Total Due:");
			expect(extraction.rawResponse).toContain("INV-2025-0847");
		});

		it("accepts evidence that wraps across lines and values written in words or month names", async () => {
			const { extraction } = await extract("lease-excerpt-001.pdf", "lease");
			const values = byField(extraction.values);

			expect(values.term_months?.value).toBe("24");
			expect(values.term_months?.locations[0]?.boxes).toHaveLength(2);
			expect(values.lease_start?.value).toBe("2025-03-01");
			expect(values.monthly_rent?.value).toBe("2350.00");
			expect(values.security_deposit?.value).toBe("3525.00");
		});

		it("records a field the document does not state as an absent gap with its reason", async () => {
			const { extraction } = await extract("market-report-excerpt-001.pdf", "market_report");
			const values = byField(extraction.values);

			expect(values.median_household_income).toMatchObject({ value: null, gapKind: "not_found" });
			expect(values.median_household_income?.gapReason).toMatch(/median household income/u);
			expect(values.vacancy_rate?.value).toBe("4.2");
			expect(values.average_rent_1br?.value).toBe("1985.00");
		});

		it("flags evidence that matches more than once as ambiguous, with every location", async () => {
			const parsed = await parsePdf(fixture("invoice-001.v2.pdf"));
			await emulator.setRules([
				{
					id: "bare-date",
					match: { textContains: "$6,126.45" },
					reply: [
						{
							type: "object",
							value: answers("invoice", { issue_date: { value: "2025-09-14", evidence: "2025-09-14" } }),
						},
					],
				},
			]);

			const extraction = await extractValues({ parsed, documentType: "invoice", llm });
			const values = byField(extraction.values);

			expect(values.issue_date).toMatchObject({ value: "2025-09-14", ambiguous: true });
			expect(values.issue_date?.locations).toHaveLength(2);
		});
	});

	describe("providers", () => {
		it.each([
			{
				env: { ANTHROPIC_API_KEY: "key" },
				baseURL: "https://api.anthropic.com/v1",
				path: "/v1/messages",
				model: "claude-sonnet-5-5",
			},
			{
				env: { OPENAI_API_KEY: "key" },
				baseURL: "https://api.openai.com/v1",
				path: "/v1/responses",
				model: "gpt-6.2-sol",
			},
			{
				env: { OPENCODE_API_KEY: "key", LLM_MODEL: "claude-sonnet-5-5" },
				baseURL: "https://opencode.ai/inference/anthropic/v1",
				path: "/v1/messages",
				model: "claude-sonnet-5-5",
			},
			{
				env: { OPENCODE_API_KEY: "key", LLM_MODEL: "gpt-6-luna" },
				baseURL: "https://opencode.ai/inference/openai/v1",
				path: "/v1/responses",
				model: "gpt-6-luna",
			},
			{
				env: { OPENCODE_API_KEY: "key" },
				baseURL: "https://opencode.ai/inference/openai/v1",
				path: "/v1/chat/completions",
				model: "deepseek-v4.1-flash",
			},
		])("extracts the invoice with $env through $path", async ({ env, baseURL, path, model }) => {
			const hosted = llmConfig({ ...BASE, ...env });
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.reset();

			const extraction = await extractValues({
				parsed,
				documentType: "invoice",
				llm: { ...hosted, baseURL: `${emulator.origin}/v1` },
			});

			expect(hosted.baseURL).toBe(baseURL);
			expect(byField(extraction.values).total_amount).toMatchObject({ value: "5230.29", gapKind: null });
			expect(extraction.provider).toBe(hosted.provider);
			await expect(emulator.calls()).resolves.toMatchObject([{ path, model }]);
		});

		it("sends OpenCode its key as a bearer token, and tells OpenAI not to store the document", async () => {
			const fetched = vi.spyOn(globalThis, "fetch");
			const parsed = await parsePdf(fixture("invoice-001.pdf"));

			for (const env of [{ OPENCODE_API_KEY: "oc-key" }, { OPENAI_API_KEY: "oa-key" }]) {
				const hosted = llmConfig({ ...BASE, ...env });
				await extractValues({
					parsed,
					documentType: "invoice",
					llm: { ...hosted, baseURL: `${emulator.origin}/v1` },
				});
			}

			const [opencode, openai] = fetched.mock.calls.map(([, init]) => init);
			vi.restoreAllMocks();

			expect(new Headers(opencode?.headers).get("authorization")).toBe("Bearer oc-key");
			expect(new Headers(opencode?.headers).get("x-opencode-session")).not.toBeNull();
			expect(new Headers(openai?.headers).get("authorization")).toBe("Bearer oa-key");
			expect(JSON.parse(valibot.parse(valibot.string(), openai?.body))).toMatchObject({
				store: false,
				text: { format: { type: "json_schema", strict: true } },
			});
		});

		it("uses the emulator without a key, and the provider asked for by name among several keys", () => {
			const keys = { ANTHROPIC_API_KEY: "a", OPENAI_API_KEY: "b", OPENCODE_API_KEY: "c" };

			expect(llmConfig(BASE).provider).toBe("emulator");
			expect(llmConfig({ ...BASE, LLM_EMULATOR: true, OPENAI_API_KEY: "" }).provider).toBe("emulator");
			expect(llmConfig({ ...BASE, LLM_EMULATOR: false, OPENAI_API_KEY: "b" }).provider).toBe("openai");
			expect(llmConfig({ ...BASE, ...keys }).provider).toBe("anthropic");
			expect(llmConfig({ ...BASE, ...keys, LLM_PROVIDER: "opencode" })).toMatchObject({
				provider: "opencode",
				apiKey: "c",
			});
		});

		it.each([
			[{ LLM_EMULATOR: true, OPENAI_API_KEY: "b" }, /LLM_EMULATOR is true, but OPENAI_API_KEY is set/u],
			[{ LLM_EMULATOR: true, LLM_PROVIDER: "openai" as const }, /LLM_EMULATOR is true, but LLM_PROVIDER is set/u],
			[{ LLM_EMULATOR: false }, /LLM_EMULATOR is false, but no key is set/u],
			[{ LLM_PROVIDER: "openai" as const, ANTHROPIC_API_KEY: "a" }, /OPENAI_API_KEY is not set/u],
		])("refuses settings that contradict each other: %o", (env, message) => {
			expect(() => llmConfig({ ...BASE, ...env })).toThrow(message);
		});
	});

	describe("the evidence checks", () => {
		it("turns a quote that is not in the document into an unproven gap", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.setRules([
				{
					id: "hallucinated",
					match: { textContains: "$5,230.29" },
					reply: [
						{
							type: "object",
							value: answers("invoice", {
								vendor_name: { value: "Meridian Office Supply Co.", evidence: "Meridian Office Supply Co." },
							}),
						},
					],
				},
			]);

			const extraction = await extractValues({ parsed, documentType: "invoice", llm });
			const values = byField(extraction.values);

			expect(values.vendor_name).toMatchObject({ value: null, gapKind: "evidence_not_verbatim" });
			expect(values.vendor_name?.llmValue).toBe("Meridian Office Supply Co.");
		});

		it.each([
			["a digit substring", "vacancy_rate", "4", "The overall vacancy rate declined to 4.2%"],
			[
				"a computed sum",
				"average_rent_1br",
				"4525",
				"Average asking rent for a one-bedroom unit reached $1,985 per month",
			],
			["a decoy's number", "vacancy_rate", "4.9", "The overall vacancy rate declined to 4.2%"],
		])("rejects %s as not in its evidence", async (_case, field, value, evidence) => {
			const parsed = await parsePdf(fixture("market-report-excerpt-001.pdf"));
			await emulator.setRules([
				{
					id: "wrong-value",
					match: { textContains: "Shoreline Market Analytics" },
					reply: [{ type: "object", value: answers("market_report", { [field]: { value, evidence } }) }],
				},
			]);

			const extraction = await extractValues({ parsed, documentType: "market_report", llm });
			const values = byField(extraction.values);

			expect(values[field]).toMatchObject({ value: null, gapKind: "value_not_in_evidence" });
		});

		it("keeps a date the model wrote with an abbreviated month, and marks a value with no quote unproven", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.setRules([
				{
					id: "abbreviated",
					match: { textContains: "$5,230.29" },
					reply: [
						{
							type: "object",
							value: answers("invoice", {
								due_date: { value: "Oct 14, 2025", evidence: "Due Date: 2025-10-14" },
								invoice_number: { value: "INV-2025-0847", evidence: null },
							}),
						},
					],
				},
			]);

			const extraction = await extractValues({ parsed, documentType: "invoice", llm });
			const values = byField(extraction.values);

			expect(values.due_date?.value).toBe("2025-10-14");
			expect(values.invoice_number).toMatchObject({ value: null, gapKind: "evidence_not_verbatim" });
		});

		it("stores text as the document prints it, however the model capitalised or spaced it", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));

			const recased = {
				invoice_number: {
					found: true,
					value: "inv-2025-0847",
					evidence: "Invoice Number: INV-2025-0847",
					gap_reason: null,
				},
				issue_date: { found: false, value: null, evidence: null, gap_reason: "-" },
				due_date: { found: false, value: null, evidence: null, gap_reason: "-" },
				vendor_name: {
					found: true,
					value: "Meridian  Office Supplies Llc",
					evidence: "MERIDIAN OFFICE SUPPLIES LLC\n482 Commerce Way, Suite 210",
					gap_reason: null,
				},
				total_amount: { found: false, value: null, evidence: null, gap_reason: "-" },
			};

			await emulator.setRules([
				{ id: "case", match: { textContains: "$5,230.29" }, reply: [{ type: "object", value: recased }] },
			]);

			const { values } = await extractValues({ parsed, documentType: "invoice", llm });

			expect(byField(values).vendor_name).toMatchObject({
				value: "MERIDIAN OFFICE SUPPLIES LLC",
				llmValue: "Meridian  Office Supplies Llc",
			});
			expect(byField(values).invoice_number).toMatchObject({ value: "INV-2025-0847" });
		});

		it("fails a reply that leaves a field out as invalid output", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			const value = answers("invoice", {});
			await emulator.setRules([
				{
					id: "missing-field",
					match: { textContains: "$5,230.29" },
					reply: [{ type: "text", text: JSON.stringify(value).replace(/,"total_amount":\{[^}]*\}/u, "") }],
				},
			]);

			await expect(extractValues({ parsed, documentType: "invoice", llm })).rejects.toMatchObject({
				kind: "invalid_output",
			});
		});
	});

	describe("failures and checkpoints", () => {
		it("fails a malformed reply as invalid output, keeping the prompt and raw text", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.setRules([
				{
					id: "malformed",
					match: { textContains: "$5,230.29" },
					reply: [{ type: "text", text: "Sorry, I cannot help." }],
				},
			]);

			const failing = extractValues({ parsed, documentType: "invoice", llm });

			await expect(failing).rejects.toBeInstanceOf(ExtractionError);
			await expect(failing).rejects.toMatchObject({
				kind: "invalid_output",
				permanent: true,
				rawResponse: "Sorry, I cannot help.",
			});

			let prompt: string | undefined;

			try {
				await failing;
			} catch (error) {
				prompt = error instanceof ExtractionError ? error.prompt : undefined;
			}

			expect(prompt).toContain("Invoice Number:");
		});

		it("fails a provider error as an LLM error that can be retried", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.setRules([
				{ id: "down", match: { textContains: "$5,230.29" }, error: { status: 400, message: "boom" } },
			]);

			await expect(extractValues({ parsed, documentType: "invoice", llm })).rejects.toMatchObject({
				kind: "llm_error",
				permanent: false,
			});
		});

		it("fails a reply slower than the timeout as an LLM timeout that can be retried", async () => {
			const parsed = await parsePdf(fixture("invoice-001.pdf"));
			await emulator.setRules(
				[{ id: "slow", match: { textContains: "$5,230.29" }, reply: [{ type: "text", text: "{}" }] }],
				{ ttftMs: 2000 },
			);
			const impatient = llmConfig({ AI_BASE_URL: emulator.origin, LLM_TIMEOUT_MS: 300 });

			await expect(extractValues({ parsed, documentType: "invoice", llm: impatient })).rejects.toMatchObject({
				kind: "llm_timeout",
				permanent: false,
			});
		});

		it("reuses a saved response without calling the LLM again", async () => {
			const { parsed, extraction } = await extract("invoice-001.pdf", "invoice");
			await emulator.reset();

			const resumed = await extractValues({
				parsed,
				documentType: "invoice",
				llm,
				reuseResponse: extraction.rawResponse,
			});

			expect(resumed.reusedResponse).toBe(true);
			expect(resumed.values).toStrictEqual(extraction.values);
			await expect(emulator.calls()).resolves.toHaveLength(0);
		});

		it("fails a PDF without text as a permanent parse failure", async () => {
			await expect(parsePdf(new TextEncoder().encode("not a pdf"))).rejects.toMatchObject({
				kind: "parse",
				permanent: true,
			});
		});
	});

	it("asks for exactly the fields the brief's expected-fields.json lists", () => {
		const expected = valibot.parse(
			valibot.record(
				valibot.string(),
				valibot.array(valibot.object({ field: valibot.string(), type: valibot.string() })),
			),
			JSON.parse(readFileSync(`${fixturesDir}expected-fields.json`, "utf-8")),
		);

		const ours = Object.fromEntries(
			Object.entries(FIELDS).map(([type, specs]) => [type, specs.map(({ field, type: t }) => ({ field, type: t }))]),
		);

		expect(ours).toStrictEqual(expected);
	});
});

type FieldAnswerJson = { found: boolean; value: string | null; evidence: string | null; gap_reason: string | null };

// A full, correct answer for the document type with some fields overridden.
function answers(
	type: DocumentType,
	overrides: Record<string, { value: string | null; evidence: string | null }>,
): Record<string, FieldAnswerJson> {
	const correct: Record<DocumentType, Record<string, [string, string] | null>> = {
		invoice: {
			invoice_number: ["INV-2025-0847", "Invoice Number: INV-2025-0847"],
			issue_date: ["2025-09-14", "Issue Date: 2025-09-14"],
			due_date: ["2025-10-14", "Due Date: 2025-10-14"],
			vendor_name: ["MERIDIAN OFFICE SUPPLIES LLC", "MERIDIAN OFFICE SUPPLIES LLC"],
			total_amount: ["5230.29", "Total Due: $5,230.29"],
		},
		lease: {},
		market_report: {
			report_quarter: ["Q3 2025", "Reporting Period: Q3 2025"],
			market_area: ["Eastport-Harborview Submarket", "Market Area: Eastport-Harborview Submarket"],
			vacancy_rate: ["4.2", "The overall vacancy rate declined to 4.2%"],
			average_rent_1br: ["1985", "Average asking rent for a one-bedroom unit reached $1,985 per month"],
			year_over_year_rent_growth: ["3.8", "a year-over-year increase of 3.8%"],
			median_household_income: null,
		},
	};

	return Object.fromEntries(
		Object.entries(correct[type]).map(([field, pair]) => {
			const override = overrides[field];
			const [value, evidence] = override ? [override.value, override.evidence] : (pair ?? [null, null]);

			return [field, { found: value !== null, value, evidence, gap_reason: value === null ? "Not stated." : null }];
		}),
	);
}
