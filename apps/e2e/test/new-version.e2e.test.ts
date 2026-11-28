import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { FIXTURES, signIn, upload } from "./stack.ts";

const FIELDS = ["invoice number", "issue date", "due date", "vendor name", "total amount"];

// The brief's re-extraction scenario in the browser: review version 1 of the invoice,
// upload the revised invoice, and re-review only what changed (R18, R19, R22, R27).
test("after a revised invoice, only the due date and total wait for review; the rest carry over", async ({ page }) => {
	await signIn(page);
	await upload(page, "Invoice", "invoice-001.pdf");
	await expect(page.getByText("5 pending review")).toBeVisible();

	for (const field of FIELDS.filter((each) => each !== "vendor name")) {
		await page.getByRole("button", { name: `Approve ${field}`, exact: true }).click();
		await expect(
			page.getByRole("listitem", { name: new RegExp(`^${field}`, "iu") }).getByText("approved", { exact: true }),
		).toBeVisible();
	}

	await page.getByRole("button", { name: "Correct vendor name", exact: true }).click();
	await page.getByLabel("Corrected vendor name").fill("Meridian Office Supplies LLC");
	await page.getByLabel("Note").fill("Title case");
	await page.getByRole("button", { name: "Save correction" }).click();
	const vendor = page.getByRole("listitem", { name: "Vendor name, corrected" });

	await expect(vendor.getByText("Meridian Office Supplies LLC", { exact: true })).toBeVisible();
	await expect(vendor.getByText("“Title case”")).toBeVisible();

	await expect(page.getByText("All values reviewed")).toBeVisible();

	await page.getByLabel("New version").setInputFiles(`${FIXTURES}invoice-001.v2.pdf`);

	await expect(page.getByText("2 pending review")).toBeVisible();
	await expect(page.getByText("Version 2 of 2")).toBeVisible();

	for (const [field, before] of [
		["due date", "2025-10-14"],
		["total amount", "5230.29"],
	] as const) {
		const row = page.getByRole("listitem", { name: new RegExp(`^${field}`, "iu") });

		await expect(row.getByText("pending", { exact: true })).toBeVisible();
		await expect(row.getByText(`Changed from ${before} · approved`)).toBeVisible();
	}

	const carriedVendor = page.getByRole("listitem", { name: /^vendor name/iu });

	await expect(carriedVendor.getByText("Meridian Office Supplies LLC", { exact: true })).toBeVisible();
	await expect(carriedVendor.getByText("carried over", { exact: true })).toBeVisible();
	await expect(carriedVendor.getByText("“Title case”")).toBeVisible();

	for (const field of ["invoice number", "issue date", "vendor name"]) {
		await expect(
			page.getByRole("listitem", { name: new RegExp(`^${field}`, "iu") }).getByText("carried over"),
		).toBeVisible();
	}

	await page.screenshot({ path: "test-results/revised-invoice.png", fullPage: true });

	// Version 1 opens as it was: its own values, reviews and PDF, with nothing to change.
	await page.getByRole("button", { name: "Version 2 of 2" }).click();
	await page.getByRole("menuitemradio", { name: /^Version 1/u }).click();

	await expect(page.getByText("Version 1 is an earlier version. It is read-only.")).toBeVisible();
	await expect(page).toHaveURL(/[?&]version=1/u);
	await expect(page.getByText("5 of 5 values reviewed")).toBeVisible();
	const oldTotal = page.getByRole("listitem", { name: "Total amount, approved" });

	await expect(oldTotal.getByText("5230.29", { exact: true })).toBeVisible();
	await expect(oldTotal.getByText("“Total Due: $5,230.29”")).toBeVisible();
	await expect(page.getByRole("listitem", { name: "Vendor name, corrected" }).getByText("“Title case”")).toBeVisible();
	await expect(page.getByRole("button", { name: /^(?:Approve|Correct) /u })).toHaveCount(0);
	await page.keyboard.press("c");
	await expect(page.getByRole("button", { name: "Save correction" })).toHaveCount(0);

	// The link survives a reload, and the PDF it loads is version 1's file.
	const earlierPdf = page.waitForResponse((response) => /\/api\/versions\/[^/]+\/pdf$/u.test(response.url()));
	await page.reload();
	const pdfResponse = await earlierPdf;
	const served = await pdfResponse.body();
	expect(served.equals(readFileSync(`${FIXTURES}invoice-001.pdf`))).toBe(true);
	await expect(page.getByText("Version 1 is an earlier version. It is read-only.")).toBeVisible();
	await page.screenshot({ path: "test-results/earlier-version.png", fullPage: true });

	await page.getByRole("button", { name: "Open the current version" }).click();
	await expect(page.getByText("2 pending review")).toBeVisible();
	await expect(page).not.toHaveURL(/version=/u);
});
