import { DOCUMENT_TYPES } from "@paperless/extraction";
import type { DocumentType } from "@paperless/extraction";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import * as v from "valibot";

import type { AppEnv, Deps } from "#/context.ts";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const PDF_SIGNATURE = "%PDF-";
const givenTitle = v.pipe(v.string(), v.trim(), v.nonEmpty());

function isDocumentType(value: unknown): value is DocumentType {
	return DOCUMENT_TYPES.some((type) => type === value);
}

function titleFrom(filename: string): string {
	return filename.replace(/\.pdf$/iu, "").trim() || "Untitled document";
}

const uploadLimit = bodyLimit({
	maxSize: MAX_UPLOAD_BYTES + 64 * 1024,
	onError: (c) => c.json({ error: "The PDF is larger than 10 MB." }, 413),
});

// What Hono's `parseBody` returns for a multipart form.
type FormFields = Record<string, string | File | (string | File)[]>;

type Upload =
	| { ok: true; filename: string; bytes: Buffer; fields: FormFields }
	| { ok: false; status: 400 | 413 | 415; error: string };

// The checks every PDF upload passes (R34): a multipart body, a file, at most 10 MB, and
// the PDF signature, since a browser's file filter is easy to bypass.
async function readUpload(parse: () => Promise<FormFields>): Promise<Upload> {
	const body = await parse().catch(() => null);

	if (body === null) {
		return { ok: false, status: 400, error: "Send the PDF as multipart/form-data." };
	}

	const { file } = body;

	if (!(file instanceof File)) {
		return { ok: false, status: 400, error: "Attach the PDF as the `file` field." };
	}

	if (file.size > MAX_UPLOAD_BYTES) {
		return { ok: false, status: 413, error: "The PDF is larger than 10 MB." };
	}

	const bytes = Buffer.from(await file.arrayBuffer());

	if (bytes.subarray(0, PDF_SIGNATURE.length).toString("latin1") !== PDF_SIGNATURE) {
		return { ok: false, status: 415, error: "Only PDF files are accepted." };
	}

	return { ok: true, filename: file.name, bytes, fields: body };
}

// Writes go through the ledger; enqueueing waits at most 500 ms and never fails the
// request, because the sweeper enqueues anything Redis did not acknowledge (R3).
export function documentRoutes(deps: Deps) {
	const { ledger, queue, publisher } = deps;

	async function wake(attemptId: string, ref: { documentId: string; versionId: string }): Promise<void> {
		if (await queue.enqueue(attemptId)) {
			await ledger.markEnqueued(attemptId);
		}

		await publisher.publish({ kind: "status", ...ref, status: "queued" });
	}

	return (
		new Hono<AppEnv>()
			.post("/documents", uploadLimit, async (c) => {
				const upload = await readUpload(async () => await c.req.parseBody());

				if (!upload.ok) {
					return c.json({ error: upload.error }, upload.status);
				}

				const { type, title } = upload.fields;

				if (!isDocumentType(type)) {
					return c.json({ error: `Choose a document type: ${DOCUMENT_TYPES.join(", ")}.` }, 422);
				}

				const created = await ledger.createDocument({
					type,
					title: v.is(givenTitle, title) ? title.trim() : titleFrom(upload.filename),
					filename: upload.filename,
					bytes: upload.bytes,
				});

				if (created === null) {
					return c.json({ error: "Could not create the document." }, 500);
				}

				await wake(created.attemptId, created);

				return c.json({ documentId: created.documentId, versionId: created.versionId, status: "queued" as const }, 201);
			})
			// A revised PDF for the same document; its type stays the document's (R4, D23).
			.post("/documents/:id/versions", uploadLimit, async (c) => {
				const upload = await readUpload(async () => await c.req.parseBody());

				if (!upload.ok) {
					return c.json({ error: upload.error }, upload.status);
				}

				const created = await ledger.createVersion(c.req.param("id"), {
					filename: upload.filename,
					bytes: upload.bytes,
				});

				if (created === "missing") {
					return c.json({ error: "No such document." }, 404);
				}

				if (created === "busy") {
					return c.json({ error: "The current version is still being extracted; upload again once it finishes." }, 409);
				}

				await wake(created.attemptId, created);

				return c.json(
					{
						documentId: created.documentId,
						versionId: created.versionId,
						number: created.number,
						status: "queued" as const,
					},
					201,
				);
			})
			.post("/versions/:id/retry", async (c) => {
				const versionId = c.req.param("id");

				if (!(await deps.readModel.versionExists(versionId))) {
					return c.json({ error: "No such version." }, 404);
				}

				const retried = await ledger.retry(versionId);

				if (retried === null) {
					return c.json({ error: "Only the latest version, once failed, can be retried." }, 409);
				}

				await wake(retried.attemptId, retried);

				return c.json({ versionId, attemptId: retried.attemptId, status: "queued" as const }, 202);
			})
	);
}
