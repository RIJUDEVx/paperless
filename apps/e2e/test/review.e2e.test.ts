import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { resetEmulator, restart, setEmulatorRules, signIn, start, stop, upload } from "./stack.ts";

test.afterEach(async () => {
	await resetEmulator();
});

test("the three seeded documents are extracted, with values beside their evidence and gaps by class", async ({
	page,
}) => {
	await signIn(page);
	const rows = page.getByRole("row");

	await expect(
		rows.filter({ hasText: "Invoice — Meridian Office Supplies" }).getByText("extracted").filter({ visible: true }),
	).toBeVisible();
	await expect(
		rows.filter({ hasText: "Lease excerpt" }).getByText("extracted").filter({ visible: true }),
	).toBeVisible();
	await expect(
		rows.filter({ hasText: "Market report excerpt" }).getByText("extracted").filter({ visible: true }),
	).toBeVisible();

	await page.getByRole("link", { name: /Market report excerpt/u }).click();

	await expect(page.getByText("The overall vacancy rate declined to 4.2%")).toBeVisible();
	await expect(
		page.getByRole("listitem", { name: /median household income/iu }).getByText("Gap · absent"),
	).toBeVisible();
	await page.screenshot({ path: "test-results/market-report-detail.png", fullPage: true });
});

test("an upload shows its status live until its values appear", async ({ page }) => {
	await signIn(page);
	await upload(page, "Lease", "lease-excerpt-001.pdf");

	await expect(page.getByText("Dana Okafor").first()).toBeVisible();
	await expect(page.getByText("extracted").filter({ visible: true })).toBeVisible();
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

	await expect(page.getByText("extracted").filter({ visible: true })).toBeVisible();
});

test("a PDF that cannot be read fails with its reason, and can be retried", async ({ page }) => {
	await signIn(page);
	await page
		.getByLabel("PDF")
		.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 broken") });
	await page.getByRole("radio", { name: "Lease", exact: true }).check({ force: true });
	await page.getByRole("button", { name: "Upload and extract" }).click();

	await expect(page.getByText("The PDF could not be read")).toBeVisible();
	await expect(page.getByRole("link", { name: "Upload a new document" })).toBeVisible();

	const retried = page.waitForResponse((response) => response.url().endsWith("/retry"));
	await page.getByRole("button", { name: "Retry" }).click();
	const response = await retried;
	expect(response.status()).toBe(202);

	// The same file fails the same way, and stays retryable.
	await expect(page.getByRole("button", { name: "Retry" })).toBeEnabled();
	await expect(page.getByText("The PDF could not be read")).toBeVisible();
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
	await expect(page.locator('[aria-current="step"]', { hasText: "Asking the LLM" })).toBeVisible();

	restart("worker");

	await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
	await page.screenshot({ path: "test-results/interrupted.png", fullPage: true });
	await resetEmulator();
	await page.getByRole("button", { name: "Resume" }).click();

	await expect(page.getByText("extracted").filter({ visible: true })).toBeVisible();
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

async function scrollY(page: Page): Promise<number> {
	return Number(await page.evaluate("window.scrollY"));
}

test("the list keeps its filter, sort and scroll, and a document its selected value, across a round trip", async ({
	page,
}) => {
	await signIn(page);
	await page.getByRole("tab", { name: /Needs review/u }).click();
	await page.getByRole("button", { name: "Document", exact: true }).click();
	// Clicking scrolls the link into view first, so the list is measured where it is left.
	const market = page.getByRole("link", { name: /Market report excerpt/u });
	await market.scrollIntoViewIfNeeded();
	const scrolled = await scrollY(page);

	await market.click();
	await expect(page.getByText(/pending review/u)).toBeVisible();
	const current = page.locator('li[aria-current="true"]');
	await expect(current).toHaveAttribute("aria-label", "Report quarter, pending");
	await page.keyboard.press("j");
	await expect(current).toHaveAttribute("aria-label", "Market area, pending");

	await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Documents" }).click();

	await expect(page.getByRole("tab", { selected: true })).toContainText("Needs review");
	await expect(page.locator('th[aria-sort="ascending"]')).toContainText("Document");
	await expect.poll(async () => await scrollY(page)).toBe(scrolled);

	await page.goBack();

	await expect(current).toHaveAttribute("aria-label", "Market area, pending");
});
