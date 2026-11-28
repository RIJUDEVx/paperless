// Where /api/* goes on the server. Better Auth keeps its /api/auth prefix; every other
// route drops /api. The base may carry a path, and the request's own path never chooses the
// host: resolving "//elsewhere" against the base would send the request, cookies included,
// to another machine.
export function upstreamUrl(requestUrl: string, base: string): URL {
	const { pathname, search } = new URL(requestUrl);
	const isAuth = pathname === "/api/auth" || pathname.startsWith("/api/auth/");
	const path = isAuth ? pathname : pathname.slice("/api".length);
	const target = new URL(base);

	target.pathname = `${target.pathname.replace(/\/+$/u, "")}/${path.replace(/^\/+/u, "")}`;
	target.search = search;

	return target;
}
