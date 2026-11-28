# Coding standards

The review contract: what a reviewer checks in a diff. Read it when reviewing, not when implementing a step. Adapted from selegic-core.

Mechanical rules are checkable against the diff. Judgement calls are reviewer calls, never hard violations.

## Mechanical

- **Invariants**: every invariant in [AGENTS.md](./AGENTS.md#invariants) holds on every path the diff touches, including retry and crash recovery. A breach is always `hard`.
- **Generated**: generated files change only through their generator (see AGENTS.md).
- **Boundaries**: a package is imported through its `exports` entries; its own files through `#/` with the real extension.
- **Types**: lint bans `any`; never propose it as a fix. A named alias whose body is `any` or `unknown`, used where lint rejects the bare keyword, is a breach.
- **Dependencies**: through the catalog.
- **Style**: Tailwind v4 (`@theme` inline, `oklch`).

## Judgement

Quote the hunk, name the call, never a hard violation.

- **Thin routes**: route files and HTTP handlers coordinate only. Logic lives in a module that a test can reach without HTTP.
- **Boring shared**: complexity lives where the domain is; shared packages (`ui`, `config`) stay boring.
- **Prove it**: verify on the real artifact at the head under review. Proof that names no commit, or an earlier one, is stale.
- **Honest assertions**: a `// SAFETY:` comment names an invariant the code before the assertion checks or cites. One that restates the cast is hollow.
- **Verifiable units**: multi-step work ships as small units that each end in a check.
- **Tests**: per AGENTS.md#testing. A test that still passes with every import returning `undefined` gets rewritten or deleted.
- **Taste**: comments say why and move with the code. Prefer one-liners (YAGNI). If a rule fights the task, the author says so and gets a yes before breaking it.

## How a review uses this

1. Run the `code-review` skill for the two-axis flow (Standards against this file, Spec against the brief).
2. Report a mechanical breach as `hard`, citing the rule and the hunk.
3. Report a judgement call as `judgement`, quoting the hunk. It never blocks on its own.
4. Skip what tooling enforces. If no documented rule applies, say nothing.
5. Enforced config beats prose: never flag code that passes lint and the type checker for breaking a doc that disagrees with them; report the stale doc as `judgement`.
