import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { document, documentVersion, extractionAttempt } from "@paperless/db/domain";
import { user } from "@paperless/db/schema/auth";
import { startTestDatabase } from "@paperless/db/test-database";
import type { TestDatabase } from "@paperless/db/test-database";
import { count } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../src/bin/migrate-and-seed.ts", import.meta.url));

type Counts = { documents?: number; versions?: number; attempts?: number; users?: number };

// The developer's own .env must not reach these runs; the shell wins over it.
const NO_LLM_KEYS = {
	LLM_EMULATOR: "true",
	LLM_PROVIDER: "",
	ANTHROPIC_API_KEY: "",
	OPENAI_API_KEY: "",
	OPENCODE_API_KEY: "",
};

const BAD_SETTINGS = [
	{ settings: { LLM_EMULATOR: "maybe" }, names: "LLM_EMULATOR" },
	{ settings: { LLM_PROVIDER: "gemini" }, names: "LLM_PROVIDER" },
	{ settings: { LLM_EMULATOR: "true", OPENAI_API_KEY: "not-a-real-key" }, names: "OPENAI_API_KEY is set" },
	{ settings: { DATABASE_URL: "" }, names: "DATABASE_URL" },
];

describe("migrate and seed", () => {
	let database: TestDatabase;
	let afterFirst: Counts;
	let afterSecond: Counts;
	let secondOutput: string;
	let refusals: { status: number | null; output: string }[];

	async function counts(): Promise<Counts> {
		const [documents] = await database.db.select({ n: count() }).from(document);
		const [versions] = await database.db.select({ n: count() }).from(documentVersion);
		const [attempts] = await database.db.select({ n: count() }).from(extractionAttempt);
		const [users] = await database.db.select({ n: count() }).from(user);

		return { documents: documents?.n, versions: versions?.n, attempts: attempts?.n, users: users?.n };
	}

	// The compose `migrate` service runs on every `docker compose up`; run it twice.
	beforeAll(async () => {
		database = await startTestDatabase();

		const env = {
			...process.env,
			...NO_LLM_KEYS,
			DATABASE_URL: database.connectionString,
		};

		execFileSync(process.execPath, [script], { env });
		afterFirst = await counts();
		secondOutput = execFileSync(process.execPath, [script], { env, encoding: "utf-8" });
		afterSecond = await counts();

		refusals = BAD_SETTINGS.map(({ settings }) => {
			const run = spawnSync(process.execPath, [script], { env: { ...env, ...settings }, encoding: "utf-8" });

			return { status: run.status, output: run.stdout + run.stderr };
		});

		return database.stop;
	});

	it("seeds version 1 of the three fixture documents and the demo reviewer", () => {
		expect(afterFirst).toStrictEqual({ documents: 3, versions: 3, attempts: 3, users: 1 });
	});

	it("changes nothing on a second run", () => {
		expect(secondOutput).toContain("already seeded");
		expect(afterSecond).toStrictEqual(afterFirst);
	});

	// The schema's types, and settings that contradict each other, stop `docker compose up` here.
	it("refuses a mistyped or contradictory setting by name, never printing a key", () => {
		expect(refusals.map(({ status }) => status === 0)).toStrictEqual(BAD_SETTINGS.map(() => false));

		for (const [index, { names }] of BAD_SETTINGS.entries()) {
			expect(refusals[index]?.output).toContain(names);
			expect(refusals[index]?.output).not.toContain("not-a-real-key");
		}
	});
});
