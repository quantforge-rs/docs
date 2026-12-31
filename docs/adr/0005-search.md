# ADR 0005: Search, and what a search engine indexes

- Status: Accepted
- Date: 2026-12-31

## Context

Every version has its own pages, and many of them are the same page in another
version, nearly word for word. A search engine that finds all of them picks one,
and it can be the one for a release that the reader does not have, or for `next`,
which nobody can install.

A reader who searches on the site has the same question: a flag of `next` that is
found from `v0.2` is one that their program refuses.

`next` holds most of the documentation until 0.3 is released: the pages under
`docs/` first ship with it.

## Decision

1. **The latest release is what a search engine indexes.** Each of its pages names
   its own address as the canonical one, and `sitemap.xml` lists these pages alone.
2. **`next` and every earlier release are `noindex`.** A page there names no
   canonical address. `robots.txt` closes nothing, since a crawler that may not
   read a page never sees that it is `noindex`.
3. **One host.** Every address that a search engine or a social network is told is
   at `docs.quantforge.rs`. Any other host, such as the one Vercel gives a
   deployment, answers with `X-Robots-Tag: noindex`.
4. **The search is the one of Fumadocs**, as a route of this site,
   `/api/search`. It finds the pages of the version that is being read, and of
   another where the reader chooses that one. Every word of a query has to match.

## Options considered

| For the pages of another version         | Why not                                                                                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **`noindex`**                            | Chosen. A rule that a search engine follows, and the same one for every page.                                                               |
| Canonical to the page in the latest one  | A hint, which is passed over where two pages differ, as those of `next` and a release do. Most pages of `next` have none to name in `v0.2`. |
| Canonical where there is one, or noindex | Two rules, and a page changes from one to the other when a release adds or drops its counterpart.                                           |

| Where the search runs           | Why not                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **A route of this site**        | Chosen. A reader downloads the results alone, and nothing they type leaves the site.                                          |
| In the browser, over a download | The index of the three versions is about 9 MB, or 2 MB compressed, and grows with every release.                              |
| A hosted service                | A third party would read every query, and there would be an account, a key and a second copy of the pages to keep up to date. |

## Consequences

- What is only in `next` is not found by a search engine until it is released. The
  site's own search finds it.
- A new release takes the place of the one before in one deployment: its pages
  become the indexed ones, and those of the release before become `noindex`.
- A server builds the index at its first search, which takes longer than the ones
  after it.
- Text in a block of code is not searched. Flags, variables and defaults are in the
  tables of the CLI reference, which are.
