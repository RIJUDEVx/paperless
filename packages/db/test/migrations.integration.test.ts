import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { startTestDatabase } from "./database";
import type { TestDatabase } from "./database";

const POSTGRES_18_VERSION_NUM = 180_000;

describe("migrations", () => {
	let database: TestDatabase;

	// Returning the teardown from `beforeAll` means it only runs if the container
	// started, so a Docker failure reports itself instead of a TypeError from `stop`.
	beforeAll(async () => {
		database = await startTestDatabase();

		return database.stop;
	});

	it("every migration applies to a fresh Postgres 18", async () => {
		const result = await database.db.execute<{ server_version_num: string }>(sql`show server_version_num`);

		expect(Number(result.rows[0]?.server_version_num)).toBeGreaterThanOrEqual(POSTGRES_18_VERSION_NUM);
	});
});
