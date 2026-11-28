# Contributing to paperless

Thanks for looking at this. Paperless is small on purpose: it is a PDF review tool where every value must point at the exact passage it came from. Contributions that keep that promise clear are very welcome.

Please read the [Code of Conduct](./CODE_OF_CONDUCT.md) first. For security problems, don't open a public issue; follow [SECURITY.md](./SECURITY.md).

## Before you start

- **Look for an existing issue** before opening a new one. If you want to work on something big, open an issue first so we can agree on the shape before you write code.
- **Read the vocabulary.** [GLOSSARY.md](./GLOSSARY.md) defines the terms (version, value, gap, carry-over). Use them in code, UI text and commit messages.
- **Read the invariants** in [CLAUDE.md](./CLAUDE.md#invariants). They are the rules every change must keep, including on retries and after a crash.
- **Decisions go in ADRs.** A choice the brief leaves open, or any change to package boundaries, the schema or job coordination, gets a record in [`docs/adr/`](./docs/adr/). Copy the format of an existing one.

## Set up

You need:

- Node.js 24.19 or newer (below 27)
- pnpm 12 (the version is pinned in `package.json`; Corepack picks it up)
- Docker, for the integration tests, the end-to-end tests and the full stack

```sh
pnpm install
docker compose up          # the whole stack at http://localhost:3001
```

`pnpm install` generates the env types for the web app through a `postinstall` script. If it fails, run `pnpm env:generate`.

## The commands

Run everything from the repository root. Each command goes through Turbo, which caches it against the right inputs.

| Command | When |
|---|---|
| `pnpm check` | Lint and type-check. Run before every commit. |
| `pnpm fix` | Apply the automatic lint and format fixes. |
| `pnpm test` | Unit and integration tests. Needs Docker for integration. |
| `pnpm test:e2e` | End-to-end tests against the compose stack. Needs Docker. |
| `pnpm dev:web` | The web app with hot reload, against the compose backend. |
| `pnpm db:generate` / `pnpm db:migrate` | Schema changes. See [`packages/db`](./packages/db/README.md). |

Please don't run tool binaries directly (`vitest`, `tsc`, `oxlint`) for a check. The root scripts run the same tools with the repository's configuration.

## Code rules

The full standards are in [CODING_STANDARDS.md](./CODING_STANDARDS.md). The ones reviewers check most often:

- **Lint is strict, and disables need a reason.** Fix the code. If a rule is wrong for one file, add a scoped override with its reason to [`oxlint.config.ts`](./oxlint.config.ts). Inline `oxlint-disable`, `@ts-ignore` and `any` need a maintainer's agreement first.
- **Imports inside a package use `#/`** with the real file extension, for example `#/lib/api.ts`.
- **Catalogs.** A new dependency gets an entry in `pnpm-workspace.yaml` and a `catalog:` reference in the manifest.
- **Generated files change through their generator.** That covers `routeTree.gen.ts`, the Better Auth schema, and the migrations. Vendored code under `packages/ui/src/vendor/` is re-pulled from its registry, not edited.
- **No direct `useEffect` in React components.** Use event handlers, derived state, callback refs or keys.

## Tests

- **Integration tests are the default.** A behaviour that crosses Postgres, Redis or the LLM is tested in `test/*.integration.test.ts` against real containers. The AI emulator is the only fake, and tests change its replies with `setRules`.
- **Unit tests are for what no integration test can reach**, such as normalisation rules. They sit beside the module as `*.unit.test.ts`.
- **End-to-end tests cover what a reviewer sees**, including restarts. Add one when a change alters a screen or a recovery path.
- **No sleeps.** Wait on a signal, or move time through a seam such as `sweepExpired(lookaheadSeconds)`.
- **A test must catch a named defect.** Delete tests that only restate the implementation.

## Documentation

User-visible behaviour goes in the README of the package or app it belongs to, and in the root [README](./README.md) when it changes what a reviewer does. Keep the root README's walkthrough and API table in step with the code.

## Commits and pull requests

- **Commit messages** follow Conventional Commits, as the history does: `feat(reviews): store corrections canonically`, `fix(worker): ...`, `docs: ...`. Use the subject to say what changed and why, in one line.
- **Keep a pull request to one change.** A refactor and a behaviour change go in separate pull requests.
- **Fill in the pull request template.** Say how you tested the change and attach a screenshot for any UI change.
- **Every check must pass**: `pnpm check` and `pnpm test`. A change to what a reviewer sees also needs `pnpm test:e2e` passing.
- **Keep branches up to date** with `main` by rebasing or merging, whichever the reviewer prefers.

## Licence

By contributing, you agree that your contribution is licensed under the [Apache License 2.0](./LICENSE), the same licence as the project.
