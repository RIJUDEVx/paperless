import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";
import * as v from "valibot";

const compose = fileURLToPath(new URL("../../../docker-compose.yml", import.meta.url));
const EMULATOR = process.env.E2E_EMULATOR_URL ?? "http://localhost:4014";
export const FIXTURES = fileURLToPath(new URL("../../../fixtures/documents/", import.meta.url));

// Restarts, stops or starts one compose service the way a grader would.
export function restart(service: "worker" | "server"): void {
	execFileSync("docker", ["compose", "-f", compose, "restart", service], { stdio: "ignore" });
}

export function stop(service: "server"): void {
	execFileSync("docker", ["compose", "-f", compose, "stop", service], { stdio: "ignore" });
}

export function start(service: "server"): void {
	execFileSync("docker", ["compose", "-f", compose, "up", "-d", "--wait", service], { stdio: "ignore" });
}

type Rule = {
	id: string;
	match: { textContains: string };
	reply: { type: "object" | "text"; text?: string; value?: object }[];
};

// Swaps the emulator's scripted replies for one scenario; `resetEmulator` restores them.
export async function setEmulatorRules(rules: Rule[], ttftMs = 0): Promise<void> {
	const current = await fetch(`${EMULATOR}/_ai/rules`);
	const config = v.parse(v.looseObject({}), await current.json());

	const response = await fetch(`${EMULATOR}/_ai/rules`, {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ ...config, rules, timing: { ttftMs, chunkDelayMs: 0 } }),
	});

	expect(response.ok).toBe(true);
}

export async function resetEmulator(): Promise<void> {
	await fetch(`${EMULATOR}/_ai/reset`, { method: "POST" });
}

// The session comes from global setup; this only opens the document list.
export async function signIn(page: Page): Promise<void> {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "Documents" })).toBeVisible();
}

export async function upload(page: Page, type: "Invoice" | "Lease" | "Market report", file: string): Promise<void> {
	await page.goto("/");
	await page.getByLabel("PDF").setInputFiles(`${FIXTURES}${file}`);
	await page.getByRole("radio", { name: type, exact: true }).check({ force: true });
	await page.getByRole("button", { name: "Upload and extract" }).click();
	await expect(page).toHaveURL(/\/documents\//u);
}
