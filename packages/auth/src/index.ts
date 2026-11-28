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
		// No public sign-up: reviewers are provisioned (the seed creates the demo reviewer).
		emailAndPassword: { enabled: true, disableSignUp: true },
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		plugins: [bearer()],
	});
}

export type Auth = ReturnType<typeof createAuth>;

// Provisions a reviewer with an email and password, the way sign-up would. Public
// sign-up is off, so this is the only way an account comes to exist. False when the
// email is already taken.
export async function createReviewer(
	auth: Auth,
	reviewer: { email: string; password: string; name: string },
): Promise<boolean> {
	const context = await auth.$context;

	if ((await context.internalAdapter.findUserByEmail(reviewer.email)) !== null) {
		return false;
	}

	const user = await context.internalAdapter.createUser(
		{
			email: reviewer.email,
			name: reviewer.name,
			emailVerified: true,
		},
		{ method: "email-password" },
	);

	await context.internalAdapter.linkAccount({
		userId: user.id,
		providerId: "credential",
		accountId: user.id,
		password: await context.password.hash(reviewer.password),
	});

	return true;
}

export type Session = Auth["$Infer"]["Session"];
