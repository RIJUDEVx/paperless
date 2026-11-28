import { Hono } from "hono";
import * as v from "valibot";

import type { AppEnv, Deps } from "#/context.ts";
import { reviewInput } from "#/reviews.ts";

// POST /values/:id/review: `{ "verdict": "approve" }` or
// `{ "verdict": "correct", "value": "...", "note": "..." }` (R6). 201 when stored; 200 with
// `recorded: false` when it repeats the latest review. `verdict` says what was stored.
export function valueRoutes(deps: Deps) {
	return new Hono<AppEnv>().post("/values/:id/review", async (c) => {
		const body: unknown = await c.req.json().catch(() => null);
		const input = v.safeParse(reviewInput, body);

		if (!input.success) {
			return c.json({ error: input.issues[0]?.message ?? "Send a verdict: approve, or correct with a value." }, 400);
		}

		const reviewer = c.get("reviewer");
		const outcome = await deps.reviews.review(c.req.param("id"), reviewer, input.output);

		if (!outcome.ok) {
			return outcome.reason === "missing"
				? c.json({ error: "No such value." }, 404)
				: c.json({ error: "Only values of a document's current, extracted version can be reviewed." }, 409);
		}

		if (!outcome.recorded) {
			return c.json({ ok: true as const, recorded: false, verdict: outcome.verdict }, 200);
		}

		// Review progress changed: list views refresh through the same live path.
		await deps.publisher.publish({
			kind: "status",
			documentId: outcome.documentId,
			versionId: outcome.versionId,
			status: "extracted",
		});

		return c.json({ ok: true as const, recorded: true, verdict: outcome.verdict }, 201);
	});
}
