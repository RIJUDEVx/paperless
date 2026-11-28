# @paperless/auth

The Better Auth configuration. The [server](../../apps/server/README.md) owns authentication, and the web app reaches it through the `/api/auth` proxy.

## What it sets up

| Setting | Value | Why |
|---|---|---|
| Sign-in method | Email and password | The only method the brief needs. |
| Public sign-up | Off (`disableSignUp: true`) | Reviewers are provisioned. Compose creates the demo reviewer during seed. |
| Bearer tokens | On (`bearer()` plugin) | curl and scripts can send `Authorization: Bearer <token>` without a cookie. Sign-in returns the token in the `set-auth-token` header. |
| Trusted origins | `BETTER_AUTH_URL` plus `TRUSTED_ORIGINS` | Browser requests come from the web origin; curl comes from the server's own origin. |
| Storage | Drizzle adapter (`pg`) over the tables in `@paperless/db/schema/auth` | One database for everything. |

## Exports

- `createAuth(config, database)`: the Better Auth instance. The server uses `auth.handler` for `/api/auth/*`, `auth.api.getSession` in `requireReviewer`, and `$Infer.Session` for types.
- `createReviewer(auth, { email, password, name })`: creates a user with a hashed password and a credential account. The seed uses it for the demo reviewer. It returns `true` when it creates the user and `false` when a user with that email already exists, so running the seed again changes nothing.
- `AuthConfig`, `Session`: types.

## Configuration

| Field | Required | Use |
|---|---|---|
| `BETTER_AUTH_URL` | yes | The public origin reviewers sign in on. Its value is in `trustedOrigins` and is also the base URL for Better Auth's callbacks. |
| `BETTER_AUTH_SECRET` | yes | Signs and encrypts session data. The server requires at least 32 characters. Use a real value outside local development. |
| `TRUSTED_ORIGINS` | no | Extra origins that may call the auth endpoints, such as the server's own origin for curl. |

The server reads these from its environment (`apps/server/src/config.ts`).

## Usage

Sign in from curl, then send the token:

```sh
curl -s -D - -o /dev/null http://localhost:3000/api/auth/sign-in/email \
  -H 'content-type: application/json' \
  -d '{"email":"reviewer@paperless.local","password":"paperless-review"}' \
  | grep -i '^set-auth-token'
```

The browser doesn't need this: it signs in through `/api/auth` and keeps the cookie.

## Security notes

- A reviewer's password is stored hashed, through Better Auth's password hasher. The seed never stores the plain password.
- Sign-in is rate-limited by Better Auth. The end-to-end setup signs in once, for this reason.
- The demo reviewer's password is in the compose file and the README on purpose, so the stack runs with no `.env`. Change `DEMO_REVIEWER_PASSWORD` and `BETTER_AUTH_SECRET` for any shared deployment.

## Tests

This package has no tests of its own. Sign-in, sessions and the bearer token are tested through the server's integration tests and the end-to-end sign-in in [`apps/e2e`](../../apps/e2e/README.md).

Run from the repo root: `pnpm check`.
