# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem. Report it privately instead:

- Use [GitHub's private vulnerability reporting](https://github.com/RIJUDEVx/paperless/security/advisories/new). This is the preferred route.

Include:

- What you found, and what an attacker could do with it.
- The steps to reproduce it, against `docker compose up` or the commit you tested.
- The commit SHA or version.
- Whether you have already shared the details elsewhere.

You can expect an acknowledgement within 5 working days and a first assessment within 10. We will keep you informed while we work on a fix, and we will credit you in the advisory unless you ask us not to.

## Supported versions

Paperless has no released versions yet. Security fixes land on `main`.

## What is in scope

- Authentication and sessions: sign-in, bearer tokens, session handling, and any route that skips the reviewer check.
- Access to another reviewer's documents, or to a document's PDF bytes without a session.
- Injection: SQL, HTML, or a prompt injected through a PDF that changes stored values or the review trail.
- Uploads: a file accepted that isn't a PDF, or a body larger than the 10 MB limit.
- Anything that lets a value appear without its evidence being present in the document text.

## What is out of scope

- The demo credentials (`reviewer@paperless.local` / `paperless-review`) and the development default for `BETTER_AUTH_SECRET`. They are published on purpose so the stack runs with no setup. Change them for any shared or public deployment.
- Findings that need a compromised machine, or access to the database or Redis from outside the compose network.
- Denial of service through very large numbers of requests to a local stack.
- Reports from automated scanners with no demonstrated impact.

## Hardening notes for operators

- Set `BETTER_AUTH_SECRET` to a random value of at least 32 characters.
- Change `POSTGRES_PASSWORD` and `DEMO_REVIEWER_PASSWORD`, or remove the demo reviewer after seeding.
- Serve the web app over HTTPS and set `BETTER_AUTH_URL` to its public origin.
- Keep `TRUSTED_ORIGINS` to the origins you need. The server's own origin is only for curl.
- Don't publish Postgres or Redis ports. The compose file already keeps them internal.
