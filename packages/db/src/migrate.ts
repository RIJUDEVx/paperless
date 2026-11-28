import { fileURLToPath } from "node:url";

import { migrate } from "drizzle-orm/node-postgres/migrator";

import type { Database } from "#/index.ts";

const migrationsFolder = fileURLToPath(new URL("migrations", import.meta.url));

// Applies every migration. Only the one-shot `migrate` service runs this, so server and
// worker never race on it (drizzle's migrator takes no lock).
export async function migrateDatabase(db: Database): Promise<void> {
	await migrate(db, { migrationsFolder });
}
