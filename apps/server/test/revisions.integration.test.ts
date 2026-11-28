import { fixture } from "@paperless/testkit";
import * as v from "valibot";
import { beforeAll, describe, expect, it } from "vitest";

import type { DocumentView } from "#/client.ts";
import type { ReviewInput } from "#/reviews.ts";

import { pdfForm, startServer } from "./harness.ts";
import type { ServerHarness } from "./harness.ts";

const createdBody = v.object({ documentId: v.string(), versionId: v.string() });

async function getDocument(server: ServerHarness, id: string): Promise<DocumentView> {
	const response = await server.client.documents[":id"].$get({ param: { id } });

	if (response.status !== 200) {
		throw new Error(`GET /documents/${id} answered ${response.status}`);
	}

	return await response.json();
}

async function extract(server: ServerHarness, versionId: string): Promise<void> {
	const response = await server.client.versions[":id"].$get({ param: { id: versionId } });

	if (response.status !== 200) {
		throw new Error(`GET /versions/${versionId} answered ${response.status}`);
	}

	const version = await response.json();
	await server.runner.run(version.attempts.find((attempt) => attempt.state === "queued")?.id ?? "");
}

async function reviewValue(server: ServerHarness, valueId: string, body: ReviewInput): Promise<number> {
	const response = await server.call(`/values/${valueId}/review`, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});

	return response.status;
}

function byField(document: DocumentView) {
	return Object.fromEntries(document.values.map((each) => [each.field, each]));
}

// The brief's re-extraction requirement (R18–R22), on the real revised invoice: it changes
// the due date and the total, moves every line down, and adds a sentence that repeats the
// issue date. A reviewer must re-review exactly the two changed values.
describe("a revised version", () => {
	let server: ServerHarness;
	let documentId: string;
	let firstVersionId: string;
	let firstValueIds: Record<string, string>;
	let revised: DocumentView;

	beforeAll(async () => {
		server = await startServer();
		const upload = await server.call("/documents", { method: "POST", body: pdfForm(fixture("invoice-001.pdf")) });
		const created = v.parse(createdBody, await upload.json());
		documentId = created.documentId;
		firstVersionId = created.versionId;
		await extract(server, firstVersionId);

		const first = await getDocument(server, documentId);
		firstValueIds = Object.fromEntries(first.values.map((each) => [each.field, each.id]));

		for (const each of first.values) {
			await reviewValue(
				server,
				each.id,
				each.field === "vendor_name"
					? { verdict: "correct", value: "Meridian Office Supplies LLC", note: "Title case" }
					: { verdict: "approve" },
			);
		}

		const second = await server.call(`/documents/${documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		const secondVersion = v.parse(createdBody, await second.json());
		await extract(server, secondVersion.versionId);
		revised = await getDocument(server, documentId);

		return server.stop;
	});

	it("leaves exactly the due date and the total pending, each beside its previous value and review", () => {
		const values = byField(revised);
		const pending = revised.values.filter((each) => each.status === "pending").map((each) => each.field);

		expect(revised.currentVersion.number).toBe(2);
		expect(pending.toSorted()).toStrictEqual(["due_date", "total_amount"]);
		expect(values.due_date).toMatchObject({
			value: "2025-11-13",
			changed: true,
			previous: { value: "2025-10-14", review: { verdict: "approved" } },
		});
		expect(values.total_amount?.previous).toMatchObject({ value: "5230.29", review: { verdict: "approved" } });
	});

	it("carries the other three reviews over, corrections included", () => {
		const values = byField(revised);

		expect(values.invoice_number).toMatchObject({ status: "carried_over", changed: false });
		expect(values.issue_date).toMatchObject({ status: "carried_over", changed: false });
		expect(values.vendor_name).toMatchObject({
			status: "carried_over",
			review: {
				verdict: "corrected",
				correctedValue: "Meridian Office Supplies LLC",
				note: "Title case",
				carried: true,
			},
		});
	});

	it("counts review progress as a partition", async () => {
		const response = await server.client.documents[":id"].progress.$get({ param: { id: documentId } });

		await expect(response.json()).resolves.toMatchObject({
			pending: 2,
			approved: 0,
			corrected: 0,
			carriedOver: 3,
			total: 5,
		});
	});

	it("keeps version 1, its values, its reviews and its own parsed text queryable", async () => {
		const response = await server.client.versions[":id"].$get({ param: { id: firstVersionId } });

		if (response.status !== 200) {
			throw new Error(`GET /versions/${firstVersionId} answered ${response.status}`);
		}

		const first = await response.json();

		const dueDate = first.values.find((each) => each.field === "due_date");

		expect(first.parsedText).toContain("Total Due:");
		expect(first.parsedText).not.toContain("REVISED");
		expect(first.progress).toMatchObject({ approved: 4, corrected: 1, pending: 0 });
		expect(dueDate).toMatchObject({ value: "2025-10-14", status: "approved" });
		expect(dueDate?.history).toHaveLength(1);
	});

	it("refuses a review of a value from an earlier version", async () => {
		await expect(reviewValue(server, firstValueIds.due_date ?? "", { verdict: "approve" })).resolves.toBe(409);
	});

	it("refuses a correction without a value", async () => {
		const dueDate = byField(revised).due_date?.id ?? "";

		await expect(reviewValue(server, dueDate, { verdict: "correct", value: " " })).resolves.toBe(400);
	});

	it("approves a pending value, which then counts as approved", async () => {
		const dueDate = byField(revised).due_date?.id ?? "";

		await expect(reviewValue(server, dueDate, { verdict: "approve" })).resolves.toBe(201);

		const after = byField(await getDocument(server, documentId));

		expect(after.due_date).toMatchObject({ status: "approved", review: { verdict: "approved", carried: false } });
	});

	it("refuses to retry a failed earlier version once a newer one exists", async () => {
		await server.emulator.setRules([
			{ id: "malformed", match: { textContains: "Dana Okafor" }, reply: [{ type: "text", text: "nope" }] },
		]);

		const upload = await server.call("/documents", {
			method: "POST",
			body: pdfForm(fixture("lease-excerpt-001.pdf"), { type: "lease" }),
		});

		const lease = v.parse(createdBody, await upload.json());
		await extract(server, lease.versionId);
		await server.emulator.reset();

		const second = await server.call(`/documents/${lease.documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("lease-excerpt-001.pdf"), {}),
		});

		const retry = await server.call(`/versions/${lease.versionId}/retry`, { method: "POST" });

		const old = await server.client.versions[":id"].$get({ param: { id: lease.versionId } });

		expect(second.status).toBe(201);
		expect(retry.status).toBe(409);
		await expect(old.json()).resolves.toMatchObject({ status: "failed", action: null });
	});

	it("refuses a new version while the current one is still extracting", async () => {
		const third = await server.call(`/documents/${documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		const again = await server.call(`/documents/${documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		const thirdVersion = v.parse(createdBody, await third.json());
		const pending = await server.client.versions[":id"].$get({ param: { id: thirdVersion.versionId } });
		const pendingBody = pending.status === 200 ? await pending.json() : null;
		const queuedAttempt = pendingBody?.attempts[0]?.id;
		const claim = await server.deps.ledger.claim(queuedAttempt ?? "", "test");

		const whileExtracting = await server.call(`/documents/${documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		expect(third.status).toBe(201);
		expect(again.status).toBe(409);
		expect(claim?.versionId).toBe(thirdVersion.versionId);
		expect(whileExtracting.status).toBe(409);
	});
});

// The revised invoice repeats the issue date in a new sentence ("supersedes the version
// issued on 2025-09-14"). Same value, different passage: the approval was for a value
// backed by the labelled line, so it must not move to the narrative one (ADR-0005).
describe("a new version that quotes a different passage for an unchanged value", () => {
	let server: ServerHarness;

	beforeAll(async () => {
		server = await startServer();

		return server.stop;
	});

	it("sends the value back to pending, beside its previous value and review", async () => {
		const upload = await server.call("/documents", { method: "POST", body: pdfForm(fixture("invoice-001.pdf")) });
		const created = v.parse(createdBody, await upload.json());
		await extract(server, created.versionId);
		const first = byField(await getDocument(server, created.documentId));
		await reviewValue(server, first.issue_date?.id ?? "", { verdict: "approve" });
		await server.emulator.setRules([
			{
				id: "narrative-issue-date",
				match: { textContains: "$6,126.45" },
				reply: [
					{
						type: "object",
						value: {
							invoice_number: {
								found: true,
								value: "INV-2025-0847",
								evidence: "Invoice Number: INV-2025-0847",
								gap_reason: null,
							},
							issue_date: { found: true, value: "2025-09-14", evidence: "issued on 2025-09-14", gap_reason: null },
							due_date: { found: true, value: "2025-11-13", evidence: "Due Date: 2025-11-13", gap_reason: null },
							vendor_name: {
								found: true,
								value: "MERIDIAN OFFICE SUPPLIES LLC",
								evidence: "MERIDIAN OFFICE SUPPLIES LLC",
								gap_reason: null,
							},
							total_amount: { found: true, value: "6126.45", evidence: "Total Due: $6,126.45", gap_reason: null },
						},
					},
				],
			},
		]);

		const second = await server.call(`/documents/${created.documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		await extract(server, v.parse(createdBody, await second.json()).versionId);

		const revisedValues = byField(await getDocument(server, created.documentId));

		expect(revisedValues.issue_date).toMatchObject({
			value: "2025-09-14",
			evidence: "issued on 2025-09-14",
			status: "pending",
			changed: true,
			previous: { value: "2025-09-14", review: { verdict: "approved" } },
		});
	});
});

function answers(vendor: string, due: string, total: string) {
	return {
		invoice_number: {
			found: true,
			value: "INV-2025-0847",
			evidence: "Invoice Number: INV-2025-0847",
			gap_reason: null,
		},
		issue_date: { found: true, value: "2025-09-14", evidence: "Issue Date: 2025-09-14", gap_reason: null },
		due_date: { found: true, value: due, evidence: `Due Date: ${due}`, gap_reason: null },
		vendor_name: { found: true, value: "MERIDIAN OFFICE SUPPLIES LLC", evidence: vendor, gap_reason: null },
		total_amount: { found: true, value: total, evidence: `Total Due: ${total}`, gap_reason: null },
	};
}

// A real model quoted the vendor with its address line in version 1 and alone in version 2.
// Both passages stand in both PDFs, so nothing the reviewer approved has changed (ADR-0005).
describe("a new version that quotes less of the same unchanged passage", () => {
	let server: ServerHarness;

	beforeAll(async () => {
		server = await startServer();

		return server.stop;
	});

	it.each([
		[
			"longer in version 1",
			"MERIDIAN OFFICE SUPPLIES LLC\n482 Commerce Way, Suite 210",
			"MERIDIAN OFFICE SUPPLIES LLC",
		],
		[
			"longer in version 2",
			"MERIDIAN OFFICE SUPPLIES LLC",
			"MERIDIAN OFFICE SUPPLIES LLC\n482 Commerce Way, Suite 210",
		],
	])("carries the review over, quoted %s", async (_case, before, after) => {
		await server.emulator.setRules([
			{
				id: "v2",
				match: { textContains: "$6,126.45" },
				reply: [{ type: "object", value: answers(after, "2025-11-13", "$6,126.45") }],
			},
			{
				id: "v1",
				match: { textContains: "$5,230.29" },
				reply: [{ type: "object", value: answers(before, "2025-10-14", "$5,230.29") }],
			},
		]);

		const upload = await server.call("/documents", { method: "POST", body: pdfForm(fixture("invoice-001.pdf")) });
		const created = v.parse(createdBody, await upload.json());
		await extract(server, created.versionId);
		const first = await getDocument(server, created.documentId);

		for (const each of first.values) {
			await reviewValue(server, each.id, { verdict: "approve" });
		}

		const second = await server.call(`/documents/${created.documentId}/versions`, {
			method: "POST",
			body: pdfForm(fixture("invoice-001.v2.pdf"), {}),
		});

		await extract(server, v.parse(createdBody, await second.json()).versionId);
		const revised = await getDocument(server, created.documentId);

		expect(byField(revised).vendor_name).toMatchObject({ status: "carried_over", evidence: after });
		expect(revised.values.filter((each) => each.status === "pending").map((each) => each.field)).toStrictEqual([
			"due_date",
			"total_amount",
		]);
	});
});
