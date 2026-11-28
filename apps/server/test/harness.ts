import { createAuth, createReviewer } from "@paperless/auth";
import { startTestDatabase } from "@paperless/db/test-database";
import type { TestDatabase } from "@paperless/db/test-database";
import { llmConfig } from "@paperless/extraction";
import { createLedger, createPublisher, createQueue, createRunner } from "@paperless/jobs";
import type { Runner } from "@paperless/jobs";
import { startEmulator, startRedis } from "@paperless/testkit";
import type { Emulator, TestRedis } from "@paperless/testkit";

import { createApp } from "#/app.ts";
import { createClient } from "#/client.ts";
import type { Deps } from "#/context.ts";
import { createHub } from "#/hub.ts";
import { createReadModel } from "#/read-model.ts";
import { createReviews } from "#/reviews.ts";

export const REVIEWER = { email: "reviewer@paperless.local", password: "paperless-review", name: "Demo Reviewer" };
const ORIGIN = "http://localhost:3001";

export type ServerHarness = {
	database: TestDatabase;
	redis: TestRedis;
	emulator: Emulator;
	deps: Deps;
	app: ReturnType<typeof createApp>;
	runner: Runner;
	token: string;
	// An authenticated request against the app.
	call: (path: string, init?: RequestInit) => Promise<Response>;
	// The typed client the web app uses, signed in as the demo reviewer.
	client: ReturnType<typeof createClient>;
	stop: () => Promise<void>;
};

// The server wired exactly as `services.ts` wires it, on real containers. `redisUrl`
// can point at a dead port to run the app with Redis down.
export async function startServer(options: { redisUrl?: string; degradedMs?: number } = {}): Promise<ServerHarness> {
	const [database, redis, emulator] = await Promise.all([startTestDatabase(), startRedis(), startEmulator()]);
	const redisUrl = options.redisUrl ?? redis.url;
	const readModel = createReadModel(database.db);

	const auth = createAuth(
		{ BETTER_AUTH_URL: ORIGIN, BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters", TRUSTED_ORIGINS: [] },
		database.db,
	);

	const deps: Deps = {
		auth,
		ledger: createLedger(database.db),
		queue: createQueue(redisUrl),
		publisher: createPublisher(redis.url),
		readModel,
		reviews: createReviews(database.db),
		hub: createHub({
			readModel,
			redisUrl,
			degradedMs: options.degradedMs ?? 300,
			healthyMs: options.degradedMs ?? 300,
		}),
	};

	const app = createApp(deps);

	await deps.hub.start();
	await createReviewer(auth, REVIEWER);

	const signIn = await app.request("/api/auth/sign-in/email", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ email: REVIEWER.email, password: REVIEWER.password }),
	});

	const token = signIn.headers.get("set-auth-token") ?? "";

	return {
		database,
		redis,
		emulator,
		deps,
		app,
		token,
		runner: createRunner({
			ledger: deps.ledger,
			publisher: deps.publisher,
			llm: llmConfig({ AI_BASE_URL: emulator.origin, LLM_TIMEOUT_MS: 90_000 }),
			workerId: "test",
		}),
		call: async (path, init = {}) => {
			const headers = new Headers(init.headers);
			headers.set("authorization", `Bearer ${token}`);

			return await app.request(path, { ...init, headers });
		},
		client: createClient("http://localhost", {
			init: { headers: { authorization: `Bearer ${token}` } },
			fetch: async (input, init) => await app.request(input instanceof Request ? input : String(input), init),
		}),
		stop: async () => {
			deps.hub.stop();
			await deps.queue.close();
			await deps.publisher.close();
			await Promise.all([database.stop(), redis.stop(), emulator.stop()]);
		},
	};
}

export function pdfForm(bytes: Uint8Array, fields?: Record<string, string>, name = "invoice.pdf"): FormData {
	const form = new FormData();

	for (const [key, value] of Object.entries(fields ?? { type: "invoice" })) {
		form.set(key, value);
	}

	form.set("file", new File([new Uint8Array(bytes)], name, { type: "application/pdf" }));

	return form;
}
