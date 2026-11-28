import { chromium } from "@playwright/test";
import type { FullConfig } from "@playwright/test";

export const STORAGE_STATE = "test-results/.auth/reviewer.json";

// Signs in once and shares the session: Better Auth rate-limits sign-in (three per
// ten seconds in production), and a reviewer signs in once anyway.
export default async function globalSetup(config: FullConfig): Promise<void> {
	const baseURL = config.projects[0]?.use.baseURL ?? "http://localhost:3001";
	const browser = await chromium.launch();
	const page = await browser.newPage({ baseURL });

	await page.goto("/login");
	// The header's Sign In link renders only once React has hydrated and read the session.
	await page.getByRole("link", { name: "Sign In" }).waitFor();
	await page.locator("form").getByRole("button", { name: "Sign In" }).click();
	await page.getByRole("heading", { name: "Documents" }).waitFor();
	await page.context().storageState({ path: STORAGE_STATE });
	await browser.close();
}
