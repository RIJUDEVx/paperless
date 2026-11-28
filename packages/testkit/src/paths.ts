import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
export const fixturesDir = fileURLToPath(new URL("../../../fixtures/", import.meta.url));

// The bytes of one of the brief's sample PDFs.
export function fixture(name: string): Buffer {
	return readFileSync(`${fixturesDir}documents/${name}`);
}
