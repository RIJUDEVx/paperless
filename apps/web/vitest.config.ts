import { defineTestTiers } from "@paperless/config/vitest";
import viteReact from "@vitejs/plugin-react";

// A separate config so tests skip vite.config.ts's TanStack Start, Nitro and varlock
// plugins, which build a server and are irrelevant to component tests.
export default defineTestTiers(
	{ unit: { environment: "jsdom" } },
	{ plugins: [viteReact()], resolve: { tsconfigPaths: true } },
);
