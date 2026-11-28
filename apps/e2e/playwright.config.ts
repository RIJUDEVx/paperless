import { defineConfig, devices } from "@playwright/test";

import { STORAGE_STATE } from "./test/global-setup.ts";

// Runs against the real `docker compose` stack (D12): the e2e script brings it up and
// waits for health before the browser starts. One worker: tests restart containers.
export default defineConfig({
	testDir: "./test",
	testMatch: "**/*.e2e.test.ts",
	globalSetup: "./test/global-setup.ts",
	fullyParallel: false,
	workers: 1,
	timeout: 90_000,
	expect: { timeout: 20_000 },
	reporter: [["list"], ["html", { open: "never" }]],
	use: {
		baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
		storageState: STORAGE_STATE,
		screenshot: "on",
		trace: "retain-on-failure",
	},
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
