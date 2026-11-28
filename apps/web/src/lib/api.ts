import { createClient } from "@paperless/server/client";
import * as v from "valibot";

const errorBody = v.object({ error: v.string() });

// The typed Hono client (D4). Pages that use it render on the client only, so the
// origin is the browser's; the /api proxy forwards to the server.
export function api() {
	return createClient(`${window.location.origin}/api`, { init: { credentials: "include" } });
}

export async function readError(response: Response): Promise<string> {
	try {
		const body = v.safeParse(errorBody, await response.json());

		return body.success ? body.output.error : response.statusText;
	} catch {
		return response.statusText;
	}
}
