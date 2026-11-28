import { fileURLToPath } from "node:url";

import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import { createDb } from "../src/index";
import type { Database } from "../src/index";

// The same image docker-compose.yml runs, so integration tests exercise the
// Postgres the app ships with.
const POSTGRES_IMAGE = "postgres:18";

const migrationsFolder = fileURLToPath(new URL("../src/migrations", import.meta.url));

export interface TestDatabase {
	db: Database;
	connectionString: string;
	stop: () => Promise<void>;
}

// A throwaway Postgres with every migration applied. One per test file: start it in
// `beforeAll` and call `stop` in `afterAll`.
export async function startTestDatabase(): Promise<TestDatabase> {
	const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
	const connectionString = container.getConnectionUri();
	const db = createDb({ DATABASE_URL: connectionString });

	await migrate(db, { migrationsFolder });

	return {
		db,
		connectionString,
		stop: async () => {
			await db.$client.end();
			await container.stop();
		},
	};
}
