import { createFileRoute } from "@tanstack/react-router";

import { ENV } from "#/env.server.ts";

const BODYLESS = new Set(["GET", "HEAD"]);
const LOCAL_API = "http://localhost:3000";

// Forwards /api/* to the Hono server (D4), so the browser stays same-origin: session
// cookies need no CORS, and EventSource needs no credentials flag. Better Auth keeps its
// /api/auth prefix; every other route drops /api. The body streams through unbuffered,
// so server-sent events arrive as they are written.
async function proxy({ request }: { request: Request }): Promise<Response> {
	const url = new URL(request.url);
	const isAuth = url.pathname === "/api/auth" || url.pathname.startsWith("/api/auth/");
	const path = isAuth ? url.pathname : url.pathname.slice("/api".length);
	const headers = new Headers(request.headers);
	headers.delete("host");

	// Node's fetch needs `duplex: "half"` to stream a request body; lib.dom's RequestInit lacks it.
	const init: RequestInit & { duplex: "half" } = {
		method: request.method,
		headers,
		body: BODYLESS.has(request.method) ? null : request.body,
		redirect: "manual",
		signal: request.signal,
		duplex: "half",
	};

	const upstream = await fetch(new URL(`${path}${url.search}`, ENV.API_URL ?? LOCAL_API), init).catch(() => null);

	// The server is restarting: say so plainly; the browser's live stream retries.
	if (upstream === null) {
		return Response.json({ error: "The server is unavailable. Retrying…" }, { status: 503 });
	}

	const responseHeaders = new Headers(upstream.headers);
	responseHeaders.delete("content-encoding");
	responseHeaders.delete("content-length");

	return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}

export const Route = createFileRoute("/api/$")({
	server: {
		handlers: { GET: proxy, POST: proxy, PUT: proxy, PATCH: proxy, DELETE: proxy },
	},
});
