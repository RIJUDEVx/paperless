import { expect, test } from "@playwright/test";

import { resetEmulator, restart, setEmulatorRules, signIn, start, stop, upload } from "./stack.ts";

test.afterEach(async () => {
	await resetEmulator();
});

test("the three seeded documents are extracted, with values beside their evidence and gaps by class", async ({
	page,
}) => {
	await signIn(page);
	const rows = page.getByRole("row");

	await expect(rows.filter({ hasText: "Invoice — Meridian Office Supplies" }).getByText("extracted")).toBeVisible();
	await expect(rows.filter({ hasText: "Lease excerpt" }).getByText("extracted")).toBeVisible();
	await expect(rows.filter({ hasText: "Market report excerpt" }).getByText("extracted")).toBeVisible();

	await page.getByRole("link", { name: /Market report excerpt/u }).click();

	await expect(page.getByText("The overall vacancy rate declined to 4.2%")).toBeVisible();
	await expect(page.getByRole("row", { name: /median household income/iu }).getByText("Gap · absent")).toBeVisible();
	await page.screenshot({ path: "test-results/market-report-detail.png", fullPage: true });
});

test("an upload shows its status live until its values appear", async ({ page }) => {
	await signIn(page);
	await upload(page, "Lease", "lease-excerpt-001.pdf");

	await expect(page.getByText("Dana Okafor").first()).toBeVisible();
	await expect(page.getByText("extracted")).toBeVisible();
	await page.screenshot({ path: "test-results/lease-uploaded.png", fullPage: true });
});

test("a failed extraction shows its reason, and Retry extracts it", async ({ page }) => {
	await signIn(page);
	await setEmulatorRules([
		{ id: "malformed", match: { textContains: "Dana Okafor" }, reply: [{ type: "text", text: "no" }] },
	]);
	await upload(page, "Lease", "lease-excerpt-001.pdf");

	await expect(page.getByText("Extraction failed")).toBeVisible();
	await page.screenshot({ path: "test-results/failed.png", fullPage: true });
	await resetEmulator();
	await page.getByRole("button", { name: "Retry" }).click();

	await expect(page.getByText("extracted")).toBeVisible();
});

test("restarting the worker mid-extraction offers Resume, which completes it", async ({ page }) => {
	await signIn(page);
	await setEmulatorRules(
		[
			{
				id: "slow-lease",
				match: { textContains: "Dana Okafor" },
				reply: [{ type: "text", text: "never sent: the worker restarts first" }],
			},
		],
		30_000,
	);
	await upload(page, "Lease", "lease-excerpt-001.pdf");
	await expect(page.getByText("▸ Asking the LLM")).toBeVisible();

	restart("worker");

	await expect(page.getByRole("button", { name: "Resume ▶" })).toBeVisible();
	await page.screenshot({ path: "test-results/interrupted.png", fullPage: true });
	await resetEmulator();
	await page.getByRole("button", { name: "Resume ▶" }).click();

	await expect(page.getByText("extracted")).toBeVisible();
});

test("restarting the server shows the reconnect banner until the stream is back", async ({ page }) => {
	await signIn(page);

	restart("server");

	await expect(page.getByText("Connection to the server lost")).toBeVisible();
	await expect(page.getByText("Connection to the server lost")).toBeHidden({ timeout: 60_000 });
});

test("live updates come back after the server is down long enough for the stream to give up", async ({ page }) => {
	await signIn(page);

	const refused = page.waitForResponse(
		(response) => response.url().endsWith("/api/events") && response.status() === 503,
	);

	stop("server");
	await refused;

	await expect(page.getByText("Connection to the server lost")).toBeVisible();

	start("server");

	await expect(page.getByText("Connection to the server lost")).toBeHidden({ timeout: 60_000 });
});
