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
			page.getByRole("row", { name: new RegExp(`^${field}`, "iu") }).getByText("approved", { exact: true }),
		).toBeVisible();
	}

	await page.getByRole("button", { name: "Correct vendor name", exact: true }).click();
	await page.getByLabel("Corrected vendor name").fill("Meridian Office Supplies LLC");
	await page.getByLabel("Note").fill("Title case");
	await page.getByRole("button", { name: "Save correction" }).click();
	await expect(
		page.getByText('corrected to Meridian Office Supplies LLC by Demo Reviewer — "Title case"'),
	).toBeVisible();

	await expect(page.getByText("All values reviewed")).toBeVisible();

	await page.getByLabel("New version").setInputFiles(`${FIXTURES}invoice-001.v2.pdf`);
	await page.getByRole("button", { name: "Upload version" }).click();

	await expect(page.getByText("2 pending review")).toBeVisible();
	await expect(page.getByText("version 2")).toBeVisible();

	for (const field of ["due date", "total amount"]) {
		const row = page.getByRole("row", { name: new RegExp(`^${field}`, "iu") });

		await expect(row.getByText("pending", { exact: true })).toBeVisible();
		await expect(row.getByText(/Changed\. Previously/u)).toBeVisible();
	}

	await expect(
		page.getByRole("row", { name: /^vendor name/iu }).getByText(/corrected to Meridian Office Supplies LLC/u),
	).toBeVisible();

	for (const field of ["invoice number", "issue date", "vendor name"]) {
		await expect(
			page.getByRole("row", { name: new RegExp(`^${field}`, "iu") }).getByText("carried over"),
		).toBeVisible();
	}

	await page.screenshot({ path: "test-results/revised-invoice.png", fullPage: true });
});
