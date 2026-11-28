import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@paperless/db";
import * as schema from "@paperless/db/schema/auth";
import { betterAuth } from "better-auth";
import { bearer } from "better-auth/plugins";

export type AuthConfig = {
	// The public origin reviewers sign in on (the web app, which proxies `/api/auth`).
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
	// Other origins allowed to call the auth endpoints, e.g. the server's own for curl.
	TRUSTED_ORIGINS?: readonly string[];
};

// Better Auth lives in the Hono server (D3). `bearer()` lets API clients send the
// session token as `Authorization: Bearer …` instead of a cookie.
export function createAuth(env: AuthConfig, database: Database) {
	return betterAuth({
		database: drizzleAdapter(database, { provider: "pg", schema }),
		trustedOrigins: [env.BETTER_AUTH_URL, ...(env.TRUSTED_ORIGINS ?? [])],
		emailAndPassword: { enabled: true },
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		plugins: [bearer()],
	});
}

export type Auth = ReturnType<typeof createAuth>;

export type Session = Auth["$Infer"]["Session"];
