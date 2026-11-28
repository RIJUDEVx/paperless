import { createMiddleware } from "hono/factory";

import type { AppEnv, Deps } from "#/context.ts";

// Every endpoint needs a reviewer: a session cookie from the web app, or the session
// token as `Authorization: Bearer …` (Better Auth's bearer plugin) from curl.
export function requireReviewer(auth: Deps["auth"]) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const session = await auth.api.getSession({ headers: c.req.raw.headers });

		if (session === null) {
			return c.json({ error: "Sign in first: POST /api/auth/sign-in/email." }, 401);
		}

		c.set("reviewer", { id: session.user.id, email: session.user.email, name: session.user.name });

		await next();

		return undefined;
	});
}
