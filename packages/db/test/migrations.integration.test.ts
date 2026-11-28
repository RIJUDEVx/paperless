import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";

import { startTestDatabase } from "./database";
import type { TestDatabase } from "./database";

const POSTGRES_18_VERSION_NUM = 180_000;

// Every table the migrations create; a migration that fails or goes missing drops one.
const TABLES = [
	"account",
	"document",
	"document_version",
	"extraction_attempt",
	"review",
	"session",
	"user",
	"value",
	"verification",
	"version_file",
];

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

		const tables = await database.db.execute<{ table_name: string }>(
			sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
		);

		expect(Number(result.rows[0]?.server_version_num)).toBeGreaterThanOrEqual(POSTGRES_18_VERSION_NUM);
		expect(tables.rows.map((row) => row.table_name).toSorted((a, b) => a.localeCompare(b))).toStrictEqual(TABLES);
	});
});
