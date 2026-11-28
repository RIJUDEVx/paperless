import { fixture } from "@paperless/testkit";
import * as v from "valibot";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import type { DocumentView } from "#/client.ts";
import type { ReviewInput } from "#/reviews.ts";

import { pdfForm, startServer } from "./harness.ts";
import type { ServerHarness } from "./harness.ts";
import { documentReached, nextMatching, streamMessages } from "./sse.ts";

async function postReview(server: ServerHarness, valueId: string, body: ReviewInput): Promise<Response> {
	return await server.call(`/values/${valueId}/review`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

const createdBody = v.object({ documentId: v.string(), versionId: v.string(), status: v.literal("queued") });

type Created = v.InferOutput<typeof createdBody>;

async function getDocument(server: ServerHarness, id: string): Promise<DocumentView> {
	const response = await server.client.documents[":id"].$get({ param: { id } });

	if (response.status !== 200) {
		throw new Error(`GET /documents/${id} answered ${response.status}`);
	}

	return await response.json();
}

// The attempt the version is waiting on.
async function liveAttempt(server: ServerHarness, upload: Created): Promise<string> {
	const response = await server.client.versions[":id"].$get({ param: { id: upload.versionId } });

	if (response.status !== 200) {
		throw new Error(`GET /versions/${upload.versionId} answered ${response.status}`);
	}

	const version = await response.json();

	return version.attempts.find((attempt) => attempt.state === "queued")?.id ?? "";
}

// Runs the attempt the version is waiting on, as the worker would.
async function extract(server: ServerHarness, upload: Created): Promise<void> {
	await server.runner.run(await liveAttempt(server, upload));
}

describe("the API", () => {
	let server: ServerHarness;

	beforeAll(async () => {
		server = await startServer();

		return server.stop;
	});

	afterEach(async () => {
		await server.emulator.reset();
	});

	async function upload(file = "invoice-001.pdf", type = "invoice"): Promise<Created> {
		const response = await server.call("/documents", { method: "POST", body: pdfForm(fixture(file), { type }) });

		expect(response.status).toBe(201);

		return v.parse(createdBody, await response.json());
	}

	describe("auth", () => {
		it("rejects a request without a session", async () => {
			const response = await server.app.request("/documents");

			expect(response.status).toBe(401);
		});

		it("refuses public sign-up", async () => {
			const response = await server.app.request("/api/auth/sign-up/email", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ email: "intruder@example.com", password: "intruder-pass-1", name: "Intruder" }),
			});

			expect(response.status).toBe(400);
		});

		it("answers 404, not 500, for a version id that is not a uuid", async () => {
			const response = await server.call("/versions/not-a-uuid");

			expect(response.status).toBe(404);
		});

		it("accepts the bearer token from a curl sign-in", async () => {
			const response = await server.call("/documents");

			expect(server.token).not.toBe("");
			expect(response.status).toBe(200);
		});
	});

	describe("POST /documents", () => {
		it("answers 201 queued before any LLM call", async () => {
			const callsBefore = await server.emulator.calls();
			const document = await upload();

			expect(document.status).toBe("queued");
			await expect(server.emulator.calls()).resolves.toHaveLength(callsBefore.length);
		});

		it.each([
			["a missing file", 400, "invoice", null],
			["an unknown document type", 422, "receipt", fixture("invoice-001.pdf")],
			["a file that is not a PDF", 415, "invoice", new TextEncoder().encode("hello")],
			["a file over 10 MB", 413, "invoice", new Uint8Array(10 * 1024 * 1024 + 1).fill(37)],
		])("rejects %s with %i", async (_case, status, type, bytes) => {
			const body = bytes === null ? new FormData() : pdfForm(bytes, { type });
			body.set("type", type);

			const response = await server.call("/documents", { method: "POST", body });

			expect(response.status).toBe(status);
		});

		it("names the document after the file unless a title is given", async () => {
			const document = await upload();
			const view = await getDocument(server, document.documentId);

			expect(view.title).toBe("invoice");
		});
	});

	describe("GET /documents/:id", () => {
		it("shows a queued version with no values, then every value with evidence and gaps by class", async () => {
			const document = await upload("market-report-excerpt-001.pdf", "market_report");
			const queued = await getDocument(server, document.documentId);

			expect(queued.currentVersion).toMatchObject({ number: 1, status: "queued", action: null });
			expect(queued.values).toStrictEqual([]);

			await extract(server, document);
			const extracted = await getDocument(server, document.documentId);
			const income = extracted.values.find((each) => each.field === "median_household_income");

			expect(extracted.currentVersion).toMatchObject({ status: "extracted", provider: "emulator" });
			expect(extracted.values).toHaveLength(6);
			expect(income?.gap).toMatchObject({ class: "absent", kind: "not_found" });
			expect(extracted.values.find((each) => each.field === "vacancy_rate")).toMatchObject({
				value: "4.2",
				evidence: "The overall vacancy rate declined to 4.2%",
				gap: null,
			});
		});

		it("offers retry for a failed version, and refuses to retry an extracted one", async () => {
			await server.emulator.setRules([
				{ id: "malformed", match: { textContains: "$5,230.29" }, reply: [{ type: "text", text: "nope" }] },
			]);
			const document = await upload();
			await extract(server, document);
			const failed = await getDocument(server, document.documentId);

			expect(failed.currentVersion).toMatchObject({ status: "failed", failureKind: "invalid_output", action: "retry" });

			const retry = await server.call(`/versions/${document.versionId}/retry`, { method: "POST" });

			expect(retry.status).toBe(202);

			await server.emulator.reset();
			await extract(server, document);
			const extracted = await getDocument(server, document.documentId);
			const again = await server.call(`/versions/${document.versionId}/retry`, { method: "POST" });

			expect(extracted.currentVersion.status).toBe("extracted");
			expect(again.status).toBe(409);
		});

		it("offers resume for an interrupted version", async () => {
			const document = await upload();
			const claim = await server.deps.ledger.claim(await liveAttempt(server, document), "test");

			await expect(claim === null ? Promise.resolve(false) : server.deps.ledger.interrupt(claim)).resolves.toBe(true);

			const interrupted = await getDocument(server, document.documentId);

			expect(interrupted.currentVersion).toMatchObject({
				status: "failed",
				failureKind: "interrupted",
				action: "resume",
			});
		});

		it("answers 404 for an unknown document", async () => {
			const response = await server.call("/documents/nope");

			expect(response.status).toBe(404);
		});
	});

	describe("version history", () => {
		it("lists a document's versions and serves each version's own PDF", async () => {
			const document = await upload();
			const versions = await server.client.documents[":id"].versions.$get({ param: { id: document.documentId } });
			const pdf = await server.call(`/versions/${document.versionId}/pdf`);
			const bytes = new Uint8Array(await pdf.arrayBuffer());

			await expect(versions.json()).resolves.toMatchObject({ versions: [{ id: document.versionId, number: 1 }] });
			expect(pdf.headers.get("content-type")).toBe("application/pdf");
			expect(bytes).toStrictEqual(new Uint8Array(fixture("invoice-001.pdf")));
		});
	});

	describe("reviewing gaps", () => {
		it("approves a gap as confirmed absent, and corrects another with the value the document lacks", async () => {
			const document = await upload("market-report-excerpt-001.pdf", "market_report");
			await extract(server, document);
			const before = await getDocument(server, document.documentId);
			const income = before.values.find((each) => each.field === "median_household_income");
			const vacancy = before.values.find((each) => each.field === "vacancy_rate");

			const review = async (valueId: string, body: ReviewInput) =>
				await server.call(`/values/${valueId}/review`, {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify(body),
				});

			const approved = await review(income?.id ?? "", { verdict: "approve", note: "Not in this report" });
			const corrected = await review(vacancy?.id ?? "", { verdict: "correct", value: "4.3" });
			const after = await getDocument(server, document.documentId);

			expect([approved.status, corrected.status]).toStrictEqual([201, 201]);
			expect(after.values.find((each) => each.field === "median_household_income")).toMatchObject({
				status: "approved",
				gap: { class: "absent" },
				review: { verdict: "approved", note: "Not in this report" },
			});
			expect(after.values.find((each) => each.field === "vacancy_rate")).toMatchObject({
				status: "corrected",
				value: "4.2",
				review: { correctedValue: "4.3" },
			});
			expect(after.progress).toMatchObject({ pending: 4, approved: 1, corrected: 1, gaps: { absent: 1 } });
		});
	});

	describe("reviews that change nothing", () => {
		it("records a correction to the extracted value itself as an approval", async () => {
			const document = await upload();
			await extract(server, document);
			const before = await getDocument(server, document.documentId);
			const total = before.values.find((each) => each.field === "total_amount");

			const response = await postReview(server, total?.id ?? "", {
				verdict: "correct",
				value: "$5,230.29",
				note: "Checked",
			});

			const after = await getDocument(server, document.documentId);

			await expect(response.json()).resolves.toStrictEqual({ ok: true, recorded: true, verdict: "approved" });
			expect(after.values.find((each) => each.field === "total_amount")).toMatchObject({
				status: "approved",
				review: { verdict: "approved", correctedValue: null, note: "Checked" },
			});
		});

		it("stores a correction in the field's canonical form", async () => {
			const document = await upload();
			await extract(server, document);
			const before = await getDocument(server, document.documentId);
			const total = before.values.find((each) => each.field === "total_amount");

			await postReview(server, total?.id ?? "", { verdict: "correct", value: "$5,300" });
			const after = await getDocument(server, document.documentId);

			expect(after.values.find((each) => each.field === "total_amount")).toMatchObject({
				status: "corrected",
				review: { correctedValue: "5300.00" },
			});
		});

		it("does not add a second, identical review to the value's history", async () => {
			const document = await upload();
			await extract(server, document);
			const before = await getDocument(server, document.documentId);
			const vendor = before.values.find((each) => each.field === "vendor_name");
			const correction = { verdict: "correct", value: "Meridian Office Supplies LLC", note: "Title case" } as const;

			const first = await postReview(server, vendor?.id ?? "", correction);
			const repeat = await postReview(server, vendor?.id ?? "", correction);
			const version = await server.client.versions[":id"].$get({ param: { id: document.versionId } });
			const body = version.status === 200 ? await version.json() : null;

			expect([first.status, repeat.status]).toStrictEqual([201, 200]);
			await expect(repeat.json()).resolves.toStrictEqual({ ok: true, recorded: false, verdict: "corrected" });
			expect(body?.values.find((each) => each.id === vendor?.id)?.history).toHaveLength(1);
		});
	});

	describe("GET /documents/:id/progress", () => {
		it("counts every extracted value as pending and gaps by class", async () => {
			const document = await upload("market-report-excerpt-001.pdf", "market_report");
			await extract(server, document);

			const response = await server.client.documents[":id"].progress.$get({ param: { id: document.documentId } });

			await expect(response.json()).resolves.toStrictEqual({
				pending: 6,
				approved: 0,
				corrected: 0,
				carriedOver: 0,
				gaps: { absent: 1, unproven: 0, unanswered: 0 },
				total: 6,
			});
		});
	});

	describe("GET /events", () => {
		it("sends a snapshot on connect, then each change pushed through Redis", async () => {
			const document = await upload();
			const response = await server.call("/events");
			const reader = response.body?.getReader();
			const messages = streamMessages(reader);
			const first = await messages.next();

			expect(first.value).toMatchObject({ type: "snapshot" });

			await extract(server, document);

			await expect(nextMatching(messages, documentReached(document.documentId, "extracted"))).resolves.toBeDefined();
			await reader?.cancel();
		});
	});
});

describe("live updates with Redis down", () => {
	let server: ServerHarness;

	beforeAll(async () => {
		server = await startServer({ redisUrl: "redis://127.0.0.1:1", degradedMs: 200 });

		return server.stop;
	});

	it("still accepts an upload, and the stream still sees changes through the Postgres fallback", async () => {
		const response = await server.call("/documents", { method: "POST", body: pdfForm(fixture("invoice-001.pdf")) });

		expect(response.status).toBe(201);

		const document = v.parse(createdBody, await response.json());
		const stream = await server.call("/events");
		const reader = stream.body?.getReader();
		const messages = streamMessages(reader);
		await messages.next();

		const [attemptId] = await server.deps.ledger.staleQueued(0);

		await expect(server.deps.ledger.claim(attemptId ?? "", "test")).resolves.not.toBeNull();
		await expect(nextMatching(messages, documentReached(document.documentId, "extracting"))).resolves.toBeDefined();
		await reader?.cancel();
	});
});
