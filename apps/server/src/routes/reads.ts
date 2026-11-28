import { Hono } from "hono";

import type { AppEnv, Deps } from "#/context.ts";

export function readRoutes(deps: Deps) {
	const { readModel } = deps;

	return new Hono<AppEnv>()
		.get("/documents", async (c) => c.json({ documents: await readModel.listDocuments() }))
		.get("/documents/:id", async (c) => {
			const found = await readModel.getDocument(c.req.param("id"));

			return found === null ? c.json({ error: "No such document." }, 404) : c.json(found, 200);
		})
		.get("/documents/:id/progress", async (c) => {
			const found = await readModel.getDocument(c.req.param("id"));

			return found === null ? c.json({ error: "No such document." }, 404) : c.json(found.progress, 200);
		})
		.get("/documents/:id/versions", async (c) => {
			const found = await readModel.getDocument(c.req.param("id"));

			return found === null ? c.json({ error: "No such document." }, 404) : c.json({ versions: found.versions }, 200);
		})
		.get("/versions/:id", async (c) => {
			const found = await readModel.getVersion(c.req.param("id"));

			return found === null ? c.json({ error: "No such version." }, 404) : c.json(found, 200);
		})
		.get("/versions/:id/pdf", async (c) => {
			const bytes = await readModel.pdfOf(c.req.param("id"));

			if (bytes === null) {
				return c.json({ error: "No such version." }, 404);
			}

			return c.body(new Uint8Array(bytes), 200, { "content-type": "application/pdf" });
		});
}
