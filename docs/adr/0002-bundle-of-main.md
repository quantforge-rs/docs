# ADR 0002: The address of the bundle of `main`

- Status: Accepted
- Date: 2026-12-30

## Context

The assistant's corpus is built in another repository, from the docs bundle of
`quantforge`'s `main`. It needs an address that stays the same while the bundle
behind it changes.

[ADR 0001](0001-docs-platform.md) has the bundles of releases committed here,
each by a pull request. `main` changes several times a day, which is too often
for that, and the site is to export `/next` itself, when it is built.

## Decision

The bundle of `main` is two files of a GitHub prerelease of this repository,
under the tag `next`:

- `https://github.com/quantforge-rs/docs/releases/download/next/bundle.tar.gz`
- `https://github.com/quantforge-rs/docs/releases/download/next/manifest.json`

The workflow `bundles` replaces both on every push to `main` of this repository
and on a manual dispatch. It publishes nothing where an export fails.

## Options considered

| Where                          | Why not                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| **The files of a prerelease**  | Chosen. One download without a token, at an address that does not change, and no commit for each export. |
| A branch that holds the bundle | It keeps every earlier bundle, but Vercel builds a preview of every branch, and commits here are signed. |
| A directory of `main`          | Every change of the documentation would need a pull request.                                             |
| The artifact of a workflow run | It needs a token, has another address for each run and is deleted after 90 days.                         |
| The site                       | It is not live yet, and the corpus would then wait for it.                                               |

## Consequences

- The two files are replaced one after the other, so for some seconds one can be
  missing or older than the other. The manifest inside the archive is the one
  that belongs to its files.
- An earlier bundle is not kept. Its manifest names the commit, from which
  `pnpm snapshot` makes the same pages again.
- The bundle is as old as the last run. A push to `quantforge` starts none.
