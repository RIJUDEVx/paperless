import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { document, documentVersion, extractionAttempt } from "@paperless/db/domain";
import { user } from "@paperless/db/schema/auth";
import { startTestDatabase } from "@paperless/db/test-database";
import type { TestDatabase } from "@paperless/db/test-database";
import { count } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../src/bin/migrate-and-seed.ts", import.meta.url));

type Counts = { documents?: number; versions?: number; attempts?: number; users?: number };

describe("migrate and seed", () => {
	let database: TestDatabase;
	let afterFirst: Counts;
	let afterSecond: Counts;
	let secondOutput: string;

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
		const env = { ...process.env, DATABASE_URL: database.connectionString };
		execFileSync(process.execPath, [script], { env });
		afterFirst = await counts();
		secondOutput = execFileSync(process.execPath, [script], { env, encoding: "utf-8" });
		afterSecond = await counts();

		return database.stop;
	});

	it("seeds version 1 of the three fixture documents and the demo reviewer", () => {
		expect(afterFirst).toStrictEqual({ documents: 3, versions: 3, attempts: 3, users: 1 });
	});

	it("changes nothing on a second run", () => {
		expect(secondOutput).toContain("already seeded");
		expect(afterSecond).toStrictEqual(afterFirst);
	});
});
