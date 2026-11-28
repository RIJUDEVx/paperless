import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

import { sharedIgnorePatterns } from "./lint-ignores.ts";

export default defineConfig({
	...ultracite,
	printWidth: 120,
	trailingComma: "all",
	useTabs: true,
	ignorePatterns: [
		...ultracite.ignorePatterns,
		...sharedIgnorePatterns,
		// Prose and config data are author-formatted; keep them out of oxfmt.
		"**/*.md",
		"**/*.mdx",
		"**/*.html",
		"**/*.toml",
	],
});
