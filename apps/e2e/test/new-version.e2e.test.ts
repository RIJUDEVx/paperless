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
});
