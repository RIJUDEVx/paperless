import type { Auth } from "@paperless/auth";
import type { Ledger, JobQueue, Publisher } from "@paperless/jobs";

import type { Hub } from "#/hub.ts";
import type { ReadModel } from "#/read-model.ts";
import type { Reviews } from "#/reviews.ts";

export type Deps = {
	auth: Auth;
	ledger: Ledger;
	queue: JobQueue;
	publisher: Publisher;
	readModel: ReadModel;
	reviews: Reviews;
	hub: Hub;
};

export type Reviewer = { id: string; email: string; name: string };

export type AppEnv = { Variables: { reviewer: Reviewer } };
