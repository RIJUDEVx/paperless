import { hc } from "hono/client";

import type { AppType } from "#/app.ts";

// The typed client the web app uses (D4). A changed route breaks `pnpm check`.
export function createClient(baseUrl: string, options: { init?: RequestInit; fetch?: typeof fetch } = {}) {
	return hc<AppType>(baseUrl, options);
}

export type { AppType } from "#/app.ts";

export type { HubMessage } from "#/hub.ts";

export type {
	DocumentSummary,
	DocumentView,
	FailedAction,
	ReviewProgress,
	ValueView,
	VersionSummary,
} from "#/views.ts";
