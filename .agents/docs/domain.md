# Domain docs

How the engineering skills consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: the domain language.
- **`docs/adr/`**: read the ADRs that touch the area you are about to work in.
- **`PRODUCT.md`**: users, purpose, and product principles (written by `impeccable`).

If a file does not exist yet, proceed silently. The `grilling` skill creates `GLOSSARY.md` entries and ADRs lazily, when terms or decisions actually get resolved.

## File structure

Single-context repo:

```
/
├── GLOSSARY.md
├── PRODUCT.md
├── docs/adr/
│   └── 0001-<slug>.md
├── apps/
└── packages/
```

## Use the glossary's vocabulary

When your output names a domain concept (an issue title, a refactor proposal, a hypothesis, a test name), use the term as `GLOSSARY.md` defines it, and keep the synonyms it lists under _Avoid_ out of your output.

A concept missing from the glossary is a signal: either you are inventing language the project does not use (reconsider), or there is a real gap (note it for `grilling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, say so explicitly rather than silently overriding it:

> _Contradicts ADR-0002 (supersede in-flight versions), but worth reopening because…_
