# Public repository checklist

This is for maintainers. It lists what the repository already has, what still needs a GitHub setting, and the decisions that are not in the code.

The repository is public on GitHub (checked 2026-11-28). The items below either make that public state safe to keep or describe the settings to apply.

## In the repository

These are committed to `main` as files:

- [x] **Licence.** [`LICENSE`](../LICENSE) (Apache 2.0) and [`NOTICE`](../NOTICE). Every `package.json` declares `"license": "Apache-2.0"`.
- [x] **Package metadata.** The root and every workspace package have a `description`. The root also has `keywords`, `homepage`, `bugs` and `repository`.
- [x] **Contributor files.** [`CONTRIBUTING.md`](../CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) and [`SECURITY.md`](../SECURITY.md).
- [x] **Issue and pull request templates.** [`.github/ISSUE_TEMPLATE/`](../.github/ISSUE_TEMPLATE) (blank issues are off, and security reports are routed to the private advisory form) and [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md).
- [x] **Ownership and updates.** [`.github/CODEOWNERS`](../.github/CODEOWNERS) and [`.github/dependabot.yml`](../.github/dependabot.yml) for npm and GitHub Actions.
- [x] **Workflows.** [`ci.yml`](../.github/workflows/ci.yml) runs `pnpm check` and `pnpm test` on every push and pull request. [`e2e.yml`](../.github/workflows/e2e.yml) runs the Playwright suite by hand. Neither has been run on GitHub yet.
- [x] **Search and sharing.** [`robots.txt`](../apps/web/public/robots.txt) keeps crawlers out of `/api/` and `/documents/`. Signed-in pages carry `noindex`. The sign-in page has a title, description, Open Graph and Twitter card tags, and a web manifest.
- [x] **Icons.** `favicon.svg`, `favicon.ico`, PNGs at 16, 32, 48, 180, 192 and 512 px, and `og-image.png` (1200 × 630), all in [`apps/web/public/`](../apps/web/public).

## Decisions that need a maintainer

- [ ] **Take-home terms (open, check before going public).** The README and [`CLAUDE.md`](../CLAUDE.md) describe this repository as a Lomi Labs take-home. Check the brief's terms before the code stays public. Its sample documents in [`fixtures/`](../fixtures) came with the brief, and the Apache licence does not cover them.
- [x] **Personal email in history.** Accepted: no action. The author email on the five commits on `main` stays as it is. Removing it would rewrite history, which breaks existing clones and forks.
- [ ] **Copyright holder.** [`NOTICE`](../NOTICE) names `RIJUDEVx`. Change it if the copyright should be held by someone else.
- [ ] **Social image URL.** The Open Graph and Twitter images point at `raw.githubusercontent.com` on `main`, because there is no deployed domain. Set `SOCIAL_IMAGE` in [`__root.tsx`](../apps/web/src/routes/__root.tsx) to the site's own URL once there is one.
- [ ] **Canonical URL and sitemap.** Both need a domain. Add them when the app is deployed.

## GitHub settings

The repository is already public, so each change below takes effect at once. None of them has been applied. Run them when you are ready. Settings that cannot be changed from the command line are listed at the end.

### Repository details

```sh
gh repo edit RIJUDEVx/paperless \
  --description "Review LLM-extracted values from PDFs against the exact passage each came from." \
  --add-topic pdf --add-topic llm --add-topic human-in-the-loop --add-topic extraction \
  --add-topic tanstack-start --add-topic hono --add-topic drizzle --add-topic playwright \
  --delete-branch-on-merge \
  --enable-issues \
  --enable-wiki=false \
  --enable-projects=false \
  --enable-discussions=false
```

Issues stay on because the templates route security reports to the private advisory form. Wiki, Projects and Discussions are off, because the documentation lives in the repository. Turn Discussions on if you want questions kept out of the issue list.

### Limit who can run workflows from forks

```sh
gh api -X PUT repos/RIJUDEVx/paperless/actions/permissions/fork-pr-contributor-approval \
  -f approval_policy=all_external_contributors
```

The setting is `first_time_contributors` today. This change makes every fork's pull request wait for approval before its workflows run.

### Private vulnerability reporting

```sh
gh api -X PUT repos/RIJUDEVx/paperless/private-vulnerability-reporting
```

[`SECURITY.md`](../SECURITY.md) and the issue chooser link to the advisory form. The form only works once this is on.

### Security scanning

```sh
gh repo edit RIJUDEVx/paperless --enable-advanced-security \
  --enable-secret-scanning \
  --enable-secret-scanning-push-protection
```

Dependabot alerts and security updates are switched on from the **Code security** page, under the same settings.

### Branch protection for `main`

Save this as `protection.json`, then apply it:

```json
{
  "required_status_checks": {
    "strict": true,
    "contexts": ["Lint and types", "Unit and integration tests"]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": {
    "required_approving_review_count": 1,
    "require_code_owner_reviews": true
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
```

```sh
gh api -X PUT repos/RIJUDEVx/paperless/branches/main/protection --input protection.json
```

The two contexts are the names of the jobs in `ci.yml`. A check must have run at least once before GitHub lists it. Run the workflow on a pull request first.

### Settings the command line can't change

- **Interaction limits** (Settings → Moderation). Use these only if the issue list is flooded. They restrict issues and comments to prior contributors for a set period.
- **Social preview image** (Settings → General). Upload `apps/web/public/og-image.png`. GitHub does not read it from the repository.
- **Keep my email addresses private** and **Block command-line pushes that expose my email** (github.com → Settings → Emails).

## Before you change visibility

The repository is already public, so there is nothing to change. If it is ever made private again and then re-published, run the checks in this document from the start, because the history will be public again.
