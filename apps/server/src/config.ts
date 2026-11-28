import * as v from "valibot";

const DEV_SECRET = "paperless-dev-secret-change-me-in-production";

const schema = v.object({
	// Required: compose sets it; there is no safe default to commit.
	DATABASE_URL: v.pipe(v.string(), v.nonEmpty()),
	REDIS_URL: v.optional(v.string(), "redis://localhost:6379"),
	PORT: v.optional(v.pipe(v.string(), v.transform(Number)), "3000"),
	HOST: v.optional(v.string(), "0.0.0.0"),
	BETTER_AUTH_SECRET: v.optional(v.pipe(v.string(), v.minLength(32)), DEV_SECRET),
	// The origin reviewers sign in on: the web app, which proxies /api to this server.
	BETTER_AUTH_URL: v.optional(v.string(), "http://localhost:3001"),
	// Comma-separated extra origins allowed to call auth and the API (e.g. this server's own).
	TRUSTED_ORIGINS: v.optional(v.string(), "http://localhost:3000"),
	DEMO_REVIEWER_EMAIL: v.optional(v.string(), "reviewer@paperless.local"),
	DEMO_REVIEWER_PASSWORD: v.optional(v.string(), "paperless-review"),
});

export type ServerConfig = v.InferOutput<typeof schema> & { trustedOrigins: string[] };

// Compose supplies every value, so a fresh clone runs with no .env file (R2).
export function loadConfig(env: Record<string, string | undefined>): ServerConfig {
	const config = v.parse(schema, Object.fromEntries(Object.entries(env).filter(([, value]) => value !== "")));

	const trustedOrigins = [
		config.BETTER_AUTH_URL,
		...config.TRUSTED_ORIGINS.split(",").map((origin) => origin.trim()),
	].filter((origin) => origin !== "");

	return { ...config, trustedOrigins };
}
