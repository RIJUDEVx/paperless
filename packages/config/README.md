# @paperless/config

Shared configuration that every workspace package extends. It holds no runtime code, so it's safe to change without a build.

## What it provides

### `@paperless/config/tsconfig.base.json`

One strict TypeScript setup for the repo. Notable settings:

| Setting | Why |
|---|---|
| `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters` | Catch the mistakes that matter in a data pipeline, such as an array index that may be undefined. |
| `verbatimModuleSyntax`, `isolatedModules` | Imports are kept as written, so Node's type stripping runs the same code the editor sees. |
| `allowImportingTsExtensions` | Imports use real `.ts` extensions, as the repo's `#/` rule requires. |
| `moduleResolution: bundler` | Resolves the `#/` subpath imports from each package's `package.json`. |
| `noEmit` | Nothing is compiled. The backend runs TypeScript directly on Node, so the code under review is the code that runs. |
| `types: ["node"]` | Node types only, unless a package adds more. |

### `@paperless/config/vitest`

`defineTestTiers(options, base)` builds the two test tiers every package shares:

| Project | Files | Notes |
|---|---|---|
| `unit` | `src/**/*.unit.test.{ts,tsx}` | Beside the module it tests. |
| `integration` | `test/**/*.integration.test.ts` | Node environment. `hookTimeout` is 120 seconds, to allow a cold container start. `fileParallelism` is off, so one laptop doesn't start several Postgres instances at once. |

Both projects extend the package's Vitest config. A package with no tests in a tier still passes that tier (`passWithNoTests`).

## Use

In a package's `tsconfig.json`:

```jsonc
{
  "extends": "@paperless/config/tsconfig.base.json",
  "include": ["src", "test"]
}
```

In a package's `vitest.config.ts`:

```ts
import { defineTestTiers } from "@paperless/config/vitest";

export default defineTestTiers({ integration: { /* overrides */ } });
```

The Turbo tasks `test:unit` and `test:integration` run `vitest run --project unit` and `--project integration`, so the names in each package must match.

## Changing it

Every workspace reads this package, so a change here affects all of them. After an edit, run `pnpm check` and `pnpm test` from the root.

- Don't loosen a compiler option to make one file pass. Fix the file, or add a scoped override in that package.
- Keep the integration hook budget as a setup allowance. It is not a reason to raise a test's own timeout.
