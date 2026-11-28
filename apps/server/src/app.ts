import { Hono } from "hono";
import { cors } from "hono/cors";

import type { AppEnv, Deps } from "#/context.ts";
import { requireReviewer } from "#/require-reviewer.ts";
import { documentRoutes } from "#/routes/documents.ts";
import { eventRoutes } from "#/routes/events.ts";
import { readRoutes } from "#/routes/reads.ts";

// The public API the brief names, plus the routes the review UI needs. Better Auth
// answers under /api/auth; everything else needs a signed-in reviewer.
export function createApp(deps: Deps, options: { trustedOrigins?: readonly string[] } = {}) {
	return new Hono<AppEnv>()
		.use("*", cors({ origin: [...(options.trustedOrigins ?? [])], credentials: true }))
		.get("/healthz", (c) => c.json({ ok: true, redis: deps.hub.isHealthy() }))
		.on(["GET", "POST"], "/api/auth/*", (c) => deps.auth.handler(c.req.raw))
		.use("/documents", requireReviewer(deps.auth))
		.use("/documents/*", requireReviewer(deps.auth))
		.use("/versions/*", requireReviewer(deps.auth))
		.use("/events", requireReviewer(deps.auth))
		.route("/", documentRoutes(deps))
		.route("/", readRoutes(deps))
		.route("/", eventRoutes(deps));
}

export type AppType = ReturnType<typeof createApp>;
