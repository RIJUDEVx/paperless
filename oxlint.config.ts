import { defineConfig } from "oxlint";
import type { DummyRuleMap } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import landminesPreset from "ultracite/oxlint/landmines";
import react from "ultracite/oxlint/react";
import tanstack from "ultracite/oxlint/tanstack";
import tanstackJsPlugins from "ultracite/oxlint/tanstack/js-plugins";
import vitest from "ultracite/oxlint/vitest";

import { sharedIgnorePatterns } from "./lint-ignores.ts";

// Ported from selegic-core's oxlint.config.ts. Its CRM-specific import fences,
// per-file overrides and size baseline are left out; the policy is the same.

// React Doctor's rules run through oxlint's JS plugin bridge. `selectJsPlugins`
// loads only `oxlint-plugin-react-doctor`, not the full `js-plugins` preset.
// `jsPluginSettings` must land on the root config (oxlint does not merge
// `settings` from `extends`).
const reactDoctor = selectJsPlugins(["react-doctor"]);

// A package names its own files through the `#/` subpath import (`#/*` → `./src/*`),
// never through a tsconfig-only `@/` alias: `@/` collides with npm's scope syntax and
// only resolves where a tsconfig-paths plugin is configured. Overrides that set
// `no-restricted-imports` must repeat this pattern, because an override replaces the
// root entry's options rather than merging into them.
const aliasPattern = {
	group: ["@/*", "@/**"],
	message: "Import this package's own files through `#/` (package.json `imports`), not the `@/` alias.",
};

// ── Departures from Ultracite ────────────────────────────────────────────────
//
// Ultracite's presets (`extends` below) are the lint policy. This map lists only the
// places this repo differs from them, and every entry says why.
const departures: DummyRuleMap = {
	// ── Deliberate conventions ──
	// `x == null` is the nullish check (null or undefined). eqeqeq still rejects every
	// other loose comparison.
	eqeqeq: ["error", "always", { null: "ignore" }],
	"no-eq-null": "off",
	// Function declarations hoist; declarations are required, arrows stay legal.
	"func-style": ["error", "declaration", { allowArrowFunctions: true }],
	"react/function-component-definition": "off",
	"no-use-before-define": "off",
	"no-restricted-imports": ["error", { patterns: [aliasPattern] }],
	// `type X = {...}` carries an implicit index signature that generics constrained to
	// Record<string, unknown> rely on; the rewrite to `interface` removes it.
	"typescript/consistent-type-definitions": "off",

	// ── Autofix breaks code ──
	// (`unicorn/prefer-at` stays on: unlike selegic-core, this repo enables
	// noUncheckedIndexedAccess, so `arr.at(-1)` types the same as the indexed form.)
	// Rewrites `array.includes()` to `Set.has()` without updating the declared type.
	"unicorn/prefer-set-has": "off",
	// Emits `new Array(n).fill()` with no argument, which TypeScript rejects (TS2554).
	"unicorn/no-new-array": "off",
	// Rewrites `getAttribute("data-x")` to `.dataset.x`, but `closest()` returns
	// Element, which has no `dataset` (TS2339).
	"unicorn/prefer-dom-node-dataset": "off",
	// Rewrites `() => undefined` to `() => {}`; callbacks whose return value is used
	// (useSyncExternalStore snapshots) then fail TS2345.
	"unicorn/no-useless-undefined": "off",
	// Turns `Array.from(string)` into a string spread, which typescript/no-misused-spread
	// rejects, so `pnpm fix` fails on a clean tree.
	"unicorn/prefer-spread": "off",
	// `const { items } = schema` passed to an `unknown` parameter trips
	// anti-slop/no-known-value-widening, where `schema.items` does not.
	"prefer-destructuring": "off",
	// Makes every promise-returning function `async`; require-await then flags bodies
	// with no await and its fixer cascades into return-await. require-await alone states
	// the contract: mark a function async only when it awaits.
	"typescript/promise-function-async": "off",

	// ── False positives on deliberate patterns ──
	// Misreads an awaited TanStack Start middleware `next()` as a Node-style callback.
	"node/callback-return": "off",
	// TanStack Start already splits every route into its own chunk.
	"react-doctor/prefer-dynamic-import": "off",

	// ── Complying would change behaviour ──
	// Sequential awaits are contractual in transactions, migrations, retry backoff and
	// job processing; parallelising them corrupts state.
	"no-await-in-loop": "off",
	"react-doctor/async-await-in-loop": "off",
	"react-doctor/server-sequential-independent-await": "off",
	"react-doctor/tanstack-start-loader-parallel-fetch": "off",
	// Layout-property motion is a design call, not a lint rule's.
	"react-doctor/no-layout-property-animation": "off",
	// Restates `complexity` from the core preset.
	"react-doctor/no-giant-component": "off",
};

// Ultracite's vitest preset, applied with this repo's test-file globs.
const vitestRules: DummyRuleMap = {
	...vitest.overrides?.[0]?.rules,
	// Integration tests assert real database rows; packing assertions into tuples to
	// satisfy a count makes failures harder to read.
	"vitest/max-expects": "off",
	// Both weaken `toBe(true)` to accept any truthy value.
	"vitest/prefer-to-be-falsy": "off",
	"vitest/prefer-to-be-truthy": "off",
	// Autofix rewrites `toHaveBeenCalled()` into `toHaveBeenCalledWith()`, changing meaning.
	"vitest/prefer-called-with": "off",
	// Autofix rewrites `vi.mock("mod", factory)` to `vi.mock(import("mod"), factory)`,
	// whose overloads reject partial-mock factories.
	"vitest/prefer-import-in-mock": "off",
	// Autofix turns `describe("name", ...)` into `describe(name, ...)`.
	"vitest/prefer-describe-function-title": "off",
	// Autofix turns `expect(typeof x)` into `expect(x)`, a ReferenceError for undeclared globals.
	"vitest/prefer-expect-type-of": "off",
};

// ── Additions beyond Ultracite: landmines ────────────────────────────────────
//
// @interfere/landmines catches code that passes CI while hiding a defect: fixed
// sleeps, masked flakes, polling without a signal, swallowed errors. Ultracite's
// opt-in preset loads sub-entry points no published version exports, so its rule
// names are mapped onto the single plugin.
const ultraciteLandmines: DummyRuleMap = Object.fromEntries(
	Object.entries(landminesPreset.rules ?? {}).map(([rule, setting]) => [
		rule.replace(/^landmines-[a-z]+\//u, "landmines/"),
		setting,
	]),
);

const landminesRules: DummyRuleMap = {
	...ultraciteLandmines,
	"landmines/no-clipboard-read-text": "error",
	"landmines/no-cold-import-in-test": "error",
	"landmines/no-cold-start-in-test": "error",
	"landmines/no-conditional-expect": "error",
	"landmines/no-elapsed-time-bound": "error",
	"landmines/no-imported-mutation": "error",
	"landmines/no-parameter-branch": "error",
	"landmines/no-project-max-workers": "error",
	"landmines/no-self-container-query": "error",
	"landmines/no-shared-signal": "error",
	"landmines/no-silent-catch": "error",
	"landmines/no-stale-render-assertion": "error",
	"landmines/no-styling-class-assertion": "error",
	// A package test that reads files outside its package must declare them as Turbo
	// inputs, or cached runs skip it when those files change (e.g. `fixtures/`).
	"landmines/declared-test-inputs": "error",
	"landmines/no-github-scripts": "error",
	"landmines/no-inline-hex-encoding": "error",
	// Unit tests sit beside the module they test; a `test/` directory holds only
	// cross-functional suites (integration, end-to-end) and their fixtures.
	"landmines/test-dir-only-cross-functional": "error",
	// Size limits: 500 lines per file, 6 exports per module, 20 files per folder.
	"landmines/max-file-lines": "error",
	"landmines/max-exports-per-module": "error",
	"landmines/max-files-per-directory": "error",
	"landmines/no-prefix-cluster": "error",

	// ── Off ──
	// Ultracite enables both; comments explain design decisions this take-home is
	// graded on, and return annotations document the API surface.
	"landmines/no-comments": "off",
	"landmines/no-explicit-return-types": "off",
	// anti-slop/require-readable-spacing owns blank-line spacing; two autofixing
	// spacing rules would rewrite each other's output.
	"landmines/padding-between-statements": "off",
	// Seed and migration tooling lives in a `scripts` directory.
	"landmines/no-scripts-directory": "off",
	// Reports `check`, `check-types` and `fix`, the task names Turbo runs everywhere.
	"landmines/package-scripts": "off",
};

export default defineConfig({
	options: {
		// Turns on the type-aware rules the core preset sets to error
		// (no-floating-promises, no-misused-promises, strict-boolean-expressions,
		// no-unsafe-*). Without it they are silently inactive. Needs oxlint-tsgolint.
		typeAware: true,
		// A suppression comment that no longer suppresses anything hides the next real one.
		reportUnusedDisableDirectives: "error",
	},
	env: core.env,
	extends: [core, react, tanstack, antiSlop, reactDoctor, tanstackJsPlugins],
	jsPlugins: [...reactDoctor.jsPlugins, { name: "landmines", specifier: "@interfere/landmines" }],
	settings: jsPluginSettings,
	rules: { ...departures, ...landminesRules },
	ignorePatterns: [
		...core.ignorePatterns,
		...sharedIgnorePatterns,
		// `.claude/skills` is a symlink to `.agents/skills`; the `.agents` pattern does
		// not follow it.
		"**/.claude",
	],
	overrides: [
		{
			// Test doubles for module boundaries with no DI seam (e.g. the LLM client).
			files: ["**/*.{unit,integration}.test.{ts,tsx}"],
			rules: { "anti-slop/no-module-mocking": "off" },
		},
		{
			// The shared test tiers give the integration tier's hooks a container-start
			// budget; the tests themselves keep Vitest's default timeout.
			files: ["packages/config/vitest.ts"],
			rules: { "landmines/no-flake-masking": "off" },
		},
		{
			files: [
				"**/*.{test,test-d}.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
				"**/__tests__/**/*.{ts,tsx,js,jsx,mts,cts,mjs,cjs}",
			],
			plugins: ["vitest"],
			rules: vitestRules,
		},
		{
			// `redirect()` is TanStack Router's documented control-flow value for
			// route guards, deliberately thrown instead of constructed as an Error.
			files: ["apps/web/src/routes/_auth/route.tsx", "apps/web/src/routes/login.tsx"],
			rules: { "typescript/only-throw-error": "off" },
		},
		{
			// Vendored shadcn primitives expose their whole family from one import
			// path; splitting them would break every consumer's import specifier.
			files: [
				"packages/ui/src/components/attachment.tsx",
				"packages/ui/src/components/card.tsx",
				"packages/ui/src/components/dropdown-menu.tsx",
				"packages/ui/src/components/message-scroller.tsx",
			],
			rules: { "landmines/max-exports-per-module": "off" },
		},
		{
			// A package's `src/index.ts` is its interface: it re-exports the module's
			// functions and the types callers need to use them. Splitting it into several
			// entry points would scatter one module's interface across import paths.
			// The server's `client.ts` is the same: the web app's one import of the API.
			// Drizzle schema modules export one table per name for the same reason.
			files: [
				"packages/*/src/index.ts",
				"apps/server/src/client.ts",
				"packages/db/src/schema/index.ts",
				"packages/db/src/schema/domain.ts",
			],
			rules: { "landmines/max-exports-per-module": "off" },
		},
		{
			// `buttonVariants`/`markerVariants` are part of the shadcn public API;
			// relocating them to satisfy Fast Refresh changes the module layout.
			files: ["packages/ui/src/components/button.tsx", "packages/ui/src/components/marker.tsx"],
			rules: { "react-doctor/only-export-components": "off" },
		},
		{
			// The addon is intentionally a non-interactive div that forwards clicks to
			// the adjacent input; a fieldset or key handlers would change focus order.
			files: ["packages/ui/src/components/input-group.tsx"],
			rules: {
				"jsx-a11y/prefer-tag-over-role": "off",
				"jsx-a11y/click-events-have-key-events": "off",
				"jsx-a11y/no-noninteractive-element-interactions": "off",
			},
		},
		{
			// The primitive receives `htmlFor`/children from callers; the static rule
			// cannot see the association at each usage site.
			files: ["packages/ui/src/components/label.tsx"],
			rules: { "jsx-a11y/label-has-associated-control": "off" },
		},
	],
});
