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

	return new Hono<AppEnv>()
		.post(
			"/documents",
			bodyLimit({
				maxSize: MAX_UPLOAD_BYTES + 64 * 1024,
				onError: (c) => c.json({ error: "The PDF is larger than 10 MB." }, 413),
			}),
			async (c) => {
				const body = await c.req.parseBody().catch(() => null);

				if (body === null) {
					return c.json({ error: "Send the PDF as multipart/form-data." }, 400);
				}

				const { type, file, title } = body;

				if (!(file instanceof File)) {
					return c.json({ error: "Attach the PDF as the `file` field." }, 400);
				}

				if (!isDocumentType(type)) {
					return c.json({ error: `Choose a document type: ${DOCUMENT_TYPES.join(", ")}.` }, 422);
				}

				if (file.size > MAX_UPLOAD_BYTES) {
					return c.json({ error: "The PDF is larger than 10 MB." }, 413);
				}

				const bytes = Buffer.from(await file.arrayBuffer());

				if (bytes.subarray(0, PDF_SIGNATURE.length).toString("latin1") !== PDF_SIGNATURE) {
					return c.json({ error: "Only PDF files are accepted." }, 415);
				}

				const created = await ledger.createDocument({
					type,
					title: v.is(givenTitle, title) ? title.trim() : titleFrom(file.name),
					filename: file.name,
					bytes,
				});

				if (created === null) {
					return c.json({ error: "Could not create the document." }, 500);
				}

				await wake(created.attemptId, created);

				return c.json({ documentId: created.documentId, versionId: created.versionId, status: "queued" as const }, 201);
			},
		)
		.post("/versions/:id/retry", async (c) => {
			const versionId = c.req.param("id");

			if (!(await deps.readModel.versionExists(versionId))) {
				return c.json({ error: "No such version." }, 404);
			}

			const retried = await ledger.retry(versionId);

			if (retried === null) {
				return c.json({ error: "Only a failed version can be retried." }, 409);
			}

			await wake(retried.attemptId, retried);

			return c.json({ versionId, attemptId: retried.attemptId, status: "queued" as const }, 202);
		});
}
