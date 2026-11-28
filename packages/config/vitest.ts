import { defineConfig } from "vitest/config";
import type { TestProjectInlineConfiguration, ViteUserConfig } from "vitest/config";

// Integration suites start containers in `beforeAll`, so their hooks need far longer
// than a unit test's. This is a setup budget for a cold `docker pull`, not a raised
// test timeout hiding a flaky assertion; tests themselves keep Vitest's default.
const CONTAINER_START_BUDGET_MS = 120_000;

type ProjectOverrides = NonNullable<TestProjectInlineConfiguration["test"]>;

interface TierOptions {
	unit?: ProjectOverrides;
	integration?: ProjectOverrides;
}

// The two test tiers every package shares, named to match the Turbo tasks:
// `test:unit` runs `vitest run --project unit`, and `test:integration` runs
// `--project integration`. Unit tests sit beside their module (`*.unit.test.ts`);
// integration suites live in `test/` (`*.integration.test.ts`).
export function defineTestTiers(options: TierOptions = {}, base: ViteUserConfig = {}): ViteUserConfig {
	return defineConfig({
		...base,
		test: {
			...base.test,
			// A package with no tests in a tier yet passes that tier instead of failing it.
			passWithNoTests: true,
			projects: [
				{
					extends: true,
					test: {
						name: "unit",
						include: ["src/**/*.unit.test.{ts,tsx}"],
						...options.unit,
					},
				},
				{
					extends: true,
					test: {
						name: "integration",
						include: ["test/**/*.integration.test.ts"],
						environment: "node",
						hookTimeout: CONTAINER_START_BUDGET_MS,
						// Each file starts its own containers; running files one at a time
						// keeps a laptop from booting several Postgres instances at once.
						fileParallelism: false,
						...options.integration,
					},
				},
			],
		},
	});
}
