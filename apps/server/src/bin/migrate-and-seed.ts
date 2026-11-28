import "varlock/auto-load";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createAuth, createReviewer } from "@paperless/auth";
import { createDb } from "@paperless/db";
import { migrateDatabase } from "@paperless/db/migrate";
import { DOCUMENT_TYPES, llmConfig } from "@paperless/extraction";
import { createLedger } from "@paperless/jobs";
import * as v from "valibot";
import { ENV } from "varlock/env";

import { loadConfig } from "#/config.ts";

// The compose `migrate` service: run every migration once, then seed version 1 of each
// fixture document and the demo reviewer. Safe to run on every `docker compose up`:
// existing documents and the existing reviewer are left untouched. The seed only writes
// rows; the server's and worker's sweepers enqueue the new attempts.

const fixtures = fileURLToPath(new URL(ENV.FIXTURES_DIR, import.meta.url));

const manifest = v.array(
	v.object({
		id: v.string(),
		type: v.picklist(DOCUMENT_TYPES),
		title: v.string(),
		versions: v.array(v.object({ version: v.number(), file: v.string() })),
	}),
);

// Fails `docker compose up` here, with the reason, rather than leaving a worker that
// cannot start and documents that stay queued.
try {
	const llm = llmConfig(ENV);
	process.stdout.write(`LLM: ${llm.provider} (${llm.model})\n`);
} catch (error) {
	process.stderr.write(`\nLLM settings: ${error instanceof Error ? error.message : String(error)}\n\n`);
	process.exit(1);
}

const config = loadConfig();
const db = createDb({ DATABASE_URL: config.DATABASE_URL });

await migrateDatabase(db);

const ledger = createLedger(db);
const documents = v.parse(manifest, JSON.parse(readFileSync(`${fixtures}documents.json`, "utf-8")));

for (const entry of documents) {
	const first = entry.versions.find((version) => version.version === 1);

	if (first !== undefined) {
		const created = await ledger.createDocument({
			id: entry.id,
			type: entry.type,
			title: entry.title,
			filename: first.file.split("/").at(-1) ?? first.file,
			bytes: readFileSync(`${fixtures}${first.file}`),
		});

		process.stdout.write(`${entry.id}: ${created === null ? "already seeded" : "seeded"}\n`);
	}
}

const auth = createAuth(
	{
		BETTER_AUTH_URL: config.BETTER_AUTH_URL,
		BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
		TRUSTED_ORIGINS: config.trustedOrigins,
	},
	db,
);

const created = await createReviewer(auth, {
	email: ENV.DEMO_REVIEWER_EMAIL,
	password: ENV.DEMO_REVIEWER_PASSWORD,
	name: "Demo Reviewer",
});

process.stdout.write(`reviewer ${ENV.DEMO_REVIEWER_EMAIL}: ${created ? "created" : "already exists"}\n`);

await db.$client.end();
