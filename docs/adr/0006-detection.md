# ADR 0006: How a release and a change on `main` are noticed

- Status: Accepted
- Date: 2026-12-31

## Context

[ADR 0001](0001-docs-platform.md) has this repository look for a new release of
`quantforge` on a schedule, and [ADR 0003](0003-snapshot-pull-request.md) has the
workflow `snapshot` make the pull request of one.

`/next` is exported from `main` in each build
([ADR 0004](0004-site-content.md)), and a push to `quantforge` starts no build.
To start one only when the documentation changed, something has to know what the
last build had. Production does not say so: it is behind a login until its domain
is live.

## Decision

The workflow `detect` runs twice an hour and looks for two things.

1. **A release.** The latest one of `quantforge`, which for GitHub is neither a
   draft nor a pre-release, is compared with the manifest of its version under
   `bundles/`. `detect` starts `snapshot` where that names another tag or is not
   there, unless a pull request of the version's branch has the tag already. A
   closed one counts too: it is the maintainer's no.
2. **A change on `main`.** The published bundle of `main` says what the last build
   had, since the push that deploys the site publishes it too
   ([ADR 0002](0002-bundle-of-main.md)). Where a Markdown file, `docs/nav.toml` or
   `docs/cli.json` is another one on `main` now, `detect` starts `bundles`. That
   exports `main`, calls the deploy hook of the site and replaces the bundle, in
   this order.
3. **A failure.** `detect` waits for the run it starts, and fails with it. A run
   that fails opens an issue here or brings the open one up to date, and one that
   does not fail closes it.

## Options considered

| What the last build had           | Why not                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **The published bundle's commit** | Chosen. It is public, and what reads the bundle gets the new documentation of `main` too.                            |
| The site says it                  | The exact answer, but it needs a secret until the domain is live, and a build that fails would start again each run. |
| The time of the last deployment   | It needs a token of Vercel, and a commit can be older than the moment it reached `main`.                             |

| Who calls the deploy hook   | Why not                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **`bundles`, for `detect`** | Chosen. No build starts for a `main` that does not export, and a call that fails is made again the next time. |
| `detect`, before the export | A `main` that does not export would start a build that fails, twice an hour.                                  |
| `detect`, after the bundle  | A call that fails would never be made again, since the bundle says that the site is up to date.               |

## Consequences

- A release has its pull request within an hour, and `/next` and the bundle of
  `main` follow `quantforge` within one, where ADR 0002 and ADR 0004 had them wait
  for a push to this repository. GitHub promises neither: it can start a scheduled
  run late, or leave one out.
- The address of the deploy hook is a secret of this repository, `DEPLOY_HOOK`:
  whoever has it can start a build. No other key is kept here, and none of
  `quantforge` is needed.
- A pull request that was closed, and a version that was taken away after its pull
  request was merged, are not proposed again. A dispatch of `snapshot` does it.
- Where the build of a push fails on Vercel, the bundle is ahead of production
  until the next build. Vercel reports that failure, and `detect` does not see it.
- GitHub turns the schedule of a public repository off after 60 days without
  activity in it. **Enable workflow**, on the workflow's page, turns it on again.
