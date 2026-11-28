import { describe, expect, it } from "vitest";

import { upstreamUrl } from "#/lib/upstream.ts";

// Pure URL rules a browser test cannot reach: browsers normalise these paths first.
describe("upstreamUrl", () => {
	it.each([
		["/api/documents?x=1", "http://server:3000", "http://server:3000/documents?x=1"],
		["/api/auth/sign-in/email", "http://server:3000", "http://server:3000/api/auth/sign-in/email"],
		["/api/documents/1", "https://binding.test/svc/server/", "https://binding.test/svc/server/documents/1"],
		["/api/auth/x", "https://binding.test/svc/server", "https://binding.test/svc/server/api/auth/x"],
	])("sends %s on %s to %s", (path, base, expected) => {
		expect(upstreamUrl(`https://app.test${path}`, base).href).toBe(expected);
	});

	it.each([
		"/api//evil.test/x",
		"/api///evil.test/x",
		"/api/http://evil.test/x",
		"/api/\\evil.test/x",
		"/api/auth//evil.test",
	])("never lets %s choose the host", (path) => {
		expect(upstreamUrl(`https://app.test${path}`, "http://server:3000").host).toBe("server:3000");
	});
});
