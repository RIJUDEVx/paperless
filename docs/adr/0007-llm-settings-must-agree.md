# The LLM is chosen by key, and the settings must agree

The brief leaves the provider open and asks that `docker compose up` start everything. Anthropic, OpenAI and OpenCode are supported through the AI SDK, with one prompt, one schema and one set of checks. Without a key, the emulator answers with scripted replies for the sample PDFs.

## Decisions

- **The key chooses the provider.** The first key set is used (Anthropic, OpenAI, OpenCode), unless `LLM_PROVIDER` names one. `LLM_MODEL` overrides that provider's default model.
- **`LLM_EMULATOR` says which is meant, and must agree.** `true` with a key or a provider, or `false` without a key, is an error. Unset follows the keys.
- **A contradiction stops `docker compose up`.** The one-shot `migrate` service checks the settings first and prints what to change. A worker that could not start would leave documents `queued` with no reason shown.
- **Each family through its own API:** Messages for Claude, Responses for GPT, Chat Completions for the rest. OpenAI is asked with `store: false`, so it keeps no copy of a client's document.
- **One schema for every setting:** the root `.env.schema`, checked by varlock at startup.

## Why not a silent fallback

Falling back to another provider, or to the emulator, would send client documents somewhere nobody chose, or let someone believe they were testing a real model on scripted replies.

## Consequences

- Base URLs are not passed through compose. The AI SDK refuses an empty one at import, and one exported for another tool would redirect documents.
- docker compose reads `.env` only. The root scripts (`pnpm docker:up`) also read `.env.local`.
- A resumed attempt that reuses a saved reply records the provider and model that gave it, not the ones configured now.
