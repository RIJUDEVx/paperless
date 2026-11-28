import { serve } from "@hono/node-server";
import { createSweeper } from "@paperless/jobs";

import { createApp } from "#/app.ts";
import { loadConfig } from "#/config.ts";
import { createServices } from "#/services.ts";

function logError(error: Error): void {
	process.stderr.write(`${JSON.stringify({ level: "error", service: "server", message: error.message })}\n`);
}

const config = loadConfig(process.env);
const deps = createServices(config, { onError: logError });
const sweeper = createSweeper({ ledger: deps.ledger, queue: deps.queue, publisher: deps.publisher, onError: logError });
const app = createApp(deps, { trustedOrigins: config.trustedOrigins });

await deps.hub.start();

void sweeper.start();

const server = serve({ fetch: app.fetch, port: config.PORT, hostname: config.HOST }, (info) => {
	process.stdout.write(
		`${JSON.stringify({ level: "info", service: "server", message: `listening on ${info.port}` })}\n`,
	);
});

function shutdown(): void {
	sweeper.stop();
	deps.hub.stop();
	server.close();
	void deps.queue.close().finally(() => process.exit(0));
}

process.on("SIGTERM", shutdown);

process.on("SIGINT", shutdown);
