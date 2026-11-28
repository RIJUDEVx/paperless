import { ENV } from "varlock/env";

// What the server needs; `loadConfig` reads it from the root `.env.schema`.
export type ServerConfig = {
	DATABASE_URL: string;
	REDIS_URL: string;
	PORT: number;
	HOST: string;
	BETTER_AUTH_SECRET: string;
	BETTER_AUTH_URL: string;
	trustedOrigins: string[];
};

// For the entry points, after `varlock/auto-load` has resolved and checked the schema.
export function loadConfig(): ServerConfig {
	const { DATABASE_URL, REDIS_URL, PORT, HOST, BETTER_AUTH_SECRET, BETTER_AUTH_URL } = ENV;

	if (DATABASE_URL === undefined || DATABASE_URL === "") {
		throw new Error("DATABASE_URL is required.");
	}

	const trustedOrigins = [
		BETTER_AUTH_URL,
		...(ENV.TRUSTED_ORIGINS ?? "").split(",").map((origin) => origin.trim()),
	].filter((origin) => origin !== "");

	return { DATABASE_URL, REDIS_URL, PORT, HOST, BETTER_AUTH_SECRET, BETTER_AUTH_URL, trustedOrigins };
}
