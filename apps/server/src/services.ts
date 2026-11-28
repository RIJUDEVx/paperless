import { createAuth } from "@paperless/auth";
import { createDb } from "@paperless/db";
import { createLedger, createPublisher, createQueue } from "@paperless/jobs";

import type { ServerConfig } from "#/config.ts";
import type { Deps } from "#/context.ts";
import { createHub } from "#/hub.ts";
import { createReadModel } from "#/read-model.ts";
import { createReviews } from "#/reviews.ts";

// Builds every dependency the app needs from config; tests build the same with containers.
export function createServices(config: ServerConfig, options: { onError?: (error: Error) => void } = {}): Deps {
	const db = createDb({ DATABASE_URL: config.DATABASE_URL });
	const readModel = createReadModel(db);

	return {
		auth: createAuth(
			{
				BETTER_AUTH_URL: config.BETTER_AUTH_URL,
				BETTER_AUTH_SECRET: config.BETTER_AUTH_SECRET,
				TRUSTED_ORIGINS: config.trustedOrigins,
			},
			db,
		),
		ledger: createLedger(db),
		queue: createQueue(config.REDIS_URL),
		publisher: createPublisher(config.REDIS_URL),
		readModel,
		reviews: createReviews(db),
		hub: createHub({ readModel, redisUrl: config.REDIS_URL, onError: options.onError }),
	};
}
