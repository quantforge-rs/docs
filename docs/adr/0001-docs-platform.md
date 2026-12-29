# ADR 0001: The docs platform

- Status: Accepted
- Date: 2026-12-29

## Context

QuantForge's documentation is the Markdown in
[`quantforge-rs/quantforge`](https://github.com/quantforge-rs/quantforge): its
`README.md`, its `CHANGELOG.md` and the pages under `docs/`. It is read on
GitHub, where the README links to the pages on `main`, so a reader of the
released 0.2.0 sees pages for work that is not released.

The tags `v0.1.0` and `v0.2.0` hold the README and the changelog only. The
pages under `docs/` first ship with 0.3.

`docs.quantforge.rs` will show the documentation of each release, generated
from the release's tag. The source of truth stays in `quantforge`: this
repository holds the generator, the site and the generated snapshots.

## Decision

1. **Repository.** The site lives in its own repository,
   `quantforge-rs/docs`, and it is public.
2. **Stack.** Fumadocs on Next.js, deployed as a second Vercel project beside
   the one of `quantforge.rs`, which already runs the same stack.
3. **Versions.** `v0.1`, `v0.2` and `/next` at launch, then one version per
   minor release. `/next` shows `main`, marked as unreleased.
4. **Releases.** This repository detects a new release of `quantforge` on a
   schedule. A manual dispatch does the same at once.
5. **Snapshots.** A release becomes a version through a pull request, which the
   maintainer merges by hand.
6. **CI.** The checks run on GitHub's own runners. `quantforge` is moving its
   jobs to self-hosted runners, and this repository is a named exception.

## Options considered

As read on 2026-12-29.

| Generator               | Why not                                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Fumadocs on Next.js** | Chosen. It has versions as folders with a switcher, built-in search, and `llms.txt`, per-page Markdown and an MCP endpoint for tools. |
| Docusaurus              | It has the most complete versioning, but it is a second front-end stack to maintain.                                                  |
| mdBook                  | The simplest, with no versioning of its own and no server features.                                                                   |
| Starlight               | A second front-end stack, with no built-in versioning.                                                                                |
| Zensical                | Its versioning is still early.                                                                                                        |

| How a release is noticed                    | Why not                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| **A schedule in this repository**           | Chosen. It reads the public API and needs no token in `quantforge`.              |
| A dispatch sent from `quantforge`           | It needs a token in the product repository that can start workflows in this one. |
| A build inside the crate's publish workflow | It ties the docs to publishing the crate, and adds Node to a Rust pipeline.      |

## Consequences

- A release waits for the next scheduled run before its pull request opens. The
  manual dispatch is the faster path.
- A released version's pages are committed here, so the site builds without
  reaching GitHub for them.
- The site is not a static export: an MCP endpoint needs a server.
- A fork's pull request runs on the same runners as any other, with a token
  that only reads.

## Not decided here

Whether the README's documentation table and the crate's `documentation` link
move to the site.
